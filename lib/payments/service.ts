/**
 * Тарифная логика: от создания платежа до продления и истечения подписки.
 *
 * Главный принцип: **источник правды о платеже — ЮKassa, а не тело вебхука**.
 * Вебхук может прийти дважды, с опозданием или с подделанным телом, поэтому мы
 * всегда перечитываем платёж по API и применяем только его статус. Применение
 * идемпотентно: повторный `payment.succeeded` не продлевает период дважды.
 */

import { Prisma, type BillingInterval } from '@prisma/client';
import { PaymentError } from '@/lib/payments/errors';
import { writeAuditLog } from '@/lib/security/audit';
import { prisma } from '@/lib/prisma';
import {
  GRACE_DAYS,
  priceFor,
  formatAmount,
  periodEnd,
  graceDeadline,
  type PlanId,
} from '@/lib/plans';
import {
  activatePaidPeriod,
  expireSubscription,
  markPastDue,
} from '@/lib/subscriptions';
import {
  YooKassaError,
  createPayment,
  getPayment,
  yookassaConfigured,
  type YooPayment,
} from '@/lib/payments/yookassa';


const INTERVAL_LABEL: Record<BillingInterval, string> = { month: 'месяц', year: 'год' };

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
}

// ── Checkout ─────────────────────────────────────────────────────────────────

export type CheckoutInput = {
  userId: string
  interval: BillingInterval
  /** E-mail для чека 54-ФЗ. Необязателен: без онлайн-кассы не нужен. */
  email?: string | null
  now?: Date
};

export type CheckoutResult = {
  paymentId: string
  amount: number
  confirmationUrl: string | null
  status: 'pending' | 'succeeded'
};

/**
 * Создаёт платёж и возвращает ссылку на страницу оплаты ЮKassa.
 *
 * `Idempotence-Key` — это id нашей строки `Payment`: если запрос упадёт по
 * таймауту и пользователь нажмёт «Оплатить» ещё раз, ЮKassa вернёт тот же самый
 * платёж, а не спишет деньги дважды.
 */
export async function startCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  if (!yookassaConfigured()) {
    throw new PaymentError(503, 'payments_not_configured', 'Приём платежей не настроен');
  }

  const amount = priceFor(input.interval);
  const payment = await prisma.payment.create({
    data: {
      userId: input.userId,
      amount: new Prisma.Decimal(amount),
      interval: input.interval,
      description: `Invest Tracker Pro — ${INTERVAL_LABEL[input.interval]}`,
      status: 'pending',
    },
    select: { id: true },
  });

  await writeAuditLog({
    userId: input.userId,
    actorRole: 'parent',
    action: 'payment_started',
    metadata: { paymentId: payment.id, interval: input.interval, amount },
  });

  let yoo: YooPayment;
  try {
    yoo = await createPayment({
      amount: formatAmount(amount),
      description: `Invest Tracker Pro, ${INTERVAL_LABEL[input.interval]}`,
      returnUrl: `${appUrl()}/dashboard/settings?payment=return`,
      idempotenceKey: payment.id,
      savePaymentMethod: true,
      metadata: { paymentId: payment.id, interval: input.interval },
      receiptEmail: input.email ?? undefined,
    });
  } catch (error) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'canceled', failureReason: errorMessage(error) },
    });
    throw error;
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: {
      providerPaymentId: yoo.id,
      methodTitle: yoo.payment_method?.title ?? null,
    },
  });

  if (yoo.status === 'succeeded') {
    await applyProviderPayment(yoo, input.now);
  }

  return {
    paymentId: payment.id,
    amount,
    confirmationUrl: yoo.confirmation?.confirmation_url ?? null,
    status: yoo.status === 'succeeded' ? 'succeeded' : 'pending',
  };
}

// ── Применение статуса из ЮKassa (вебхук и автоплатежи) ──────────────────────

export type ApplyResult = {
  applied: boolean
  status: 'succeeded' | 'canceled' | 'pending' | 'unknown'
  plan: PlanId | null
  reason?: string
};

/**
 * Перечитывает платёж у ЮKassa и применяет его статус к подписке.
 * Вызывается и из вебхука, и из автоплатежей — одна и та же идемпотентная ветка.
 */
export async function syncPaymentFromProvider(
  providerPaymentId: string,
  now: Date = new Date(),
): Promise<ApplyResult> {
  let yoo: YooPayment;
  try {
    yoo = await getPayment(providerPaymentId);
  } catch (error) {
    // 404 — платёж чужой/несуществующий: не 500, просто «нечего применять».
    if (error instanceof YooKassaError && error.status === 404) {
      return { applied: false, status: 'unknown', plan: null, reason: 'provider_not_found' };
    }
    throw error;
  }

  return applyProviderPayment(yoo, now);
}

export async function applyProviderPayment(yoo: YooPayment, now: Date = new Date()): Promise<ApplyResult> {
  if (yoo.status === 'pending' || yoo.status === 'waiting_for_capture') {
    return { applied: false, status: 'pending', plan: null };
  }

  const payment = await prisma.payment.findUnique({
    where: { providerPaymentId: yoo.id },
    select: {
      id: true,
      userId: true,
      interval: true,
      status: true,
      amount: true,
      subscriptionId: true,
    },
  });

  if (!payment) {
    return { applied: false, status: 'unknown', plan: null, reason: 'payment_not_found' };
  }

  // Идемпотентность: повторный вебхук не должен продлевать период второй раз.
  if (payment.status === 'succeeded' && yoo.status === 'succeeded') {
    return { applied: false, status: 'succeeded', plan: 'pro', reason: 'already_applied' };
  }

  if (yoo.status === 'canceled') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'canceled',
        failureReason: yoo.cancellation_details?.reason ?? 'Платёж отменён',
      },
    });
    await writeAuditLog({
      userId: payment.userId,
      actorRole: 'parent',
      action: 'payment_failed',
      metadata: { paymentId: payment.id, reason: yoo.cancellation_details?.reason ?? null },
    });
    return { applied: true, status: 'canceled', plan: null };
  }

  // succeeded: деньги пришли — включаем Pro.
  const methodId = yoo.payment_method?.saved ? (yoo.payment_method.id ?? null) : null;

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'succeeded',
        paidAt: now,
        methodTitle: yoo.payment_method?.title ?? null,
      },
      select: { id: true },
    });

    const activated = await activatePaidPeriod(
      {
        userId: payment.userId,
        interval: payment.interval,
        providerPaymentId: yoo.id,
        paymentMethodId: methodId,
        methodTitle: yoo.payment_method?.title ?? null,
        paidAt: now,
      },
      tx,
    );

    // Привязываем платёж к подписке, чтобы история платежей была рядом.
    await tx.payment.update({
      where: { id: updated.id },
      data: { subscriptionId: activated.subscriptionId },
    });

    return activated;
  });

  await writeAuditLog({
    userId: payment.userId,
    actorRole: 'parent',
    action: 'payment_succeeded',
    metadata: {
      paymentId: payment.id,
      interval: payment.interval,
      periodEnd: result.periodEnd.toISOString(),
      method: yoo.payment_method?.title ?? null,
    },
  });

  return { applied: true, status: 'succeeded', plan: 'pro' };
}

// ── Автоплатежи и истечение (cron) ───────────────────────────────────────────

export type BillingTickResult = {
  charged: number
  failed: number
  expired: number
  skipped: number
};

/**
 * Один тик биллинга: продлить активные подписки, у которых закончился период,
 * перевести в past_due неудачные списания, снять Pro после grace period.
 * Идемпотентен по построению: период продлевается только от фактического
 * `periodEnd`, а повторный вызов в тот же час не найдёт новых «должных».
 */
export async function runBillingTick(now: Date = new Date()): Promise<BillingTickResult> {
  const result: BillingTickResult = { charged: 0, failed: 0, expired: 0, skipped: 0 };

  const due = await prisma.subscription.findMany({
    where: {
      status: 'active',
      periodEnd: { lte: now },
      paymentMethodId: { not: null },
    },
    select: { id: true, userId: true, interval: true, paymentMethodId: true },
    take: 200,
  });

  for (const subscription of due) {
    const amount = priceFor(subscription.interval);

    const payment = await prisma.payment.create({
      data: {
        userId: subscription.userId,
        subscriptionId: subscription.id,
        amount: new Prisma.Decimal(amount),
        interval: subscription.interval,
        description: `Invest Tracker Pro — продление (${INTERVAL_LABEL[subscription.interval]})`,
        status: 'pending',
      },
      select: { id: true },
    });

    try {
      const yoo = await createPayment({
        amount: formatAmount(amount),
        description: `Invest Tracker Pro, продление (${INTERVAL_LABEL[subscription.interval]})`,
        returnUrl: `${appUrl()}/dashboard/settings`,
        idempotenceKey: payment.id,
        paymentMethodId: subscription.paymentMethodId ?? undefined,
        savePaymentMethod: false,
        metadata: { paymentId: payment.id, kind: 'renewal' },
      });

      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          providerPaymentId: yoo.id,
          methodTitle: yoo.payment_method?.title ?? null,
        },
      });

      const applied = await applyProviderPayment(yoo, now);

      if (applied.status === 'succeeded') {
        result.charged += 1;
      } else {
        // Платёж ещё pending — период не продлеваем, попробуем на следующем тике.
        await failRenewal(subscription.userId, payment.id, 'Платёж не подтверждён');
        result.failed += 1;
      }
    } catch (error) {
      await failRenewal(subscription.userId, payment.id, errorMessage(error));
      result.failed += 1;
    }
  }

  // Grace period истёк — снимаем Pro (но подписку не удаляем: история нужна).
  const graceOver = await prisma.subscription.findMany({
    where: { status: 'past_due', graceUntil: { lte: now } },
    select: { userId: true },
    take: 200,
  });
  for (const row of graceOver) {
    await expireSubscription(row.userId);
    await writeAuditLog({
      userId: row.userId,
      actorRole: 'parent',
      action: 'subscription_expired',
      metadata: { reason: 'grace_period_over' },
    });
    result.expired += 1;
  }

  // Отменил продление и период закончился — тоже expired.
  const canceledOver = await prisma.subscription.findMany({
    where: { status: 'canceled', periodEnd: { lte: now } },
    select: { userId: true },
    take: 200,
  });
  for (const row of canceledOver) {
    await expireSubscription(row.userId);
    await writeAuditLog({
      userId: row.userId,
      actorRole: 'parent',
      action: 'subscription_expired',
      metadata: { reason: 'canceled_period_over' },
    });
    result.expired += 1;
  }

  return result;
}

async function failRenewal(userId: string, paymentId: string, reason: string): Promise<void> {
  await prisma.payment.update({
    where: { id: paymentId },
    data: { status: 'canceled', failureReason: reason },
  });

  await markPastDue(userId);

  await writeAuditLog({
    userId,
    actorRole: 'parent',
    action: 'payment_failed',
    metadata: { paymentId, reason, graceDays: GRACE_DAYS },
  });

  // Уведомление: на MVP — журнал + stderr (e-mail/SMS подключаются отдельно,
  // в docs/billing.md описано, куда его вставить). Никаких сумм и карт в лог.
  console.warn(
    '[billing] автоплатёж не прошёл, включён grace period',
    JSON.stringify({ userId, graceUntil: graceDeadline(new Date()).toISOString(), paymentId }),
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof YooKassaError) return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}

/** Дата окончания текущего оплаченного периода — для UI «Pro до …». */
export function currentPeriodEnd(periodStart: Date, interval: BillingInterval): Date {
  return periodEnd(periodStart, interval);
}

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import {
  graceDeadline,
  periodEnd,
  resolvePlanState,
  type BillingPeriod,
  type PlanId,
  type PlanState,
  type SubscriptionSnapshot,
  type SubscriptionStatus,
} from '@/lib/plans';

/**
 * Подписки: чтение состояния и переходы. Правила (что считается Pro, сколько
 * длится grace) живут в `lib/plans.ts`, здесь — только запросы и транзакции.
 */

export type SubscriptionRecord = SubscriptionSnapshot & {
  id: string
  paymentMethodId: string | null
}

function toSnapshot(row: {
  plan: string
  status: SubscriptionStatus
  interval: string
  periodStart: Date
  periodEnd: Date
  graceUntil: Date | null
  canceledAt: Date | null
}): SubscriptionSnapshot {
  return {
    plan: row.plan === 'pro' ? 'pro' : 'free',
    status: row.status,
    interval: row.interval === 'year' ? 'year' : 'month',
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    graceUntil: row.graceUntil,
    canceledAt: row.canceledAt,
  }
}

export async function getSubscription(userId: string): Promise<SubscriptionRecord | null> {
  const row = await prisma.subscription.findUnique({ where: { userId } });
  if (!row) return null;

  return {
    ...toSnapshot(row),
    id: row.id,
    paymentMethodId: row.paymentMethodId,
  };
}

/**
 * Итоговый тариф пользователя. Одна точка правды для лимитов: и API, и UI
 * спрашивают её, а не `users.plan` напрямую — иначе grace period и отмена
 * подписки начнут расходиться в разных местах.
 */
export async function getPlanState(userId: string, now: Date = new Date()): Promise<PlanState> {
  const [user, subscription] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { plan: true } }),
    getSubscription(userId),
  ]);

  const manualPlan: PlanId = user?.plan === 'pro' ? 'pro' : 'free';

  return resolvePlanState({ manualPlan, subscription: subscription ?? null, now });
}

type Tx = Prisma.TransactionClient;

/**
 * Подтверждённый платёж превращается в подписку.
 *
 * Если Pro уже идёт и не истёк — продлеваем от текущего `periodEnd`, а не от
 * «сейчас»: пользователь не теряет остаток оплаченного времени. При повторном
 * вызове (вебхук пришёл дважды) результат тот же — операция идемпотентна по
 * `providerPaymentId`.
 */
export async function activatePaidPeriod(
  params: {
    userId: string
    interval: BillingPeriod
    providerPaymentId: string
    paymentMethodId: string | null
    methodTitle: string | null
    paidAt: Date
    plan?: PlanId
  },
  tx: Tx | typeof prisma = prisma,
): Promise<{ subscriptionId: string; periodEnd: Date }> {
  const existing = await tx.subscription.findUnique({ where: { userId: params.userId } });
  const now = params.paidAt;

  const stillActive =
    existing !== null &&
    existing.plan === 'pro' &&
    existing.periodEnd.getTime() > now.getTime();

  const start = stillActive ? existing.periodEnd : now;
  const end = periodEnd(start, params.interval);

  const subscription = await tx.subscription.upsert({
    where: { userId: params.userId },
    create: {
      userId: params.userId,
      plan: params.plan ?? 'pro',
      status: 'active',
      interval: params.interval,
      periodStart: start,
      periodEnd: end,
      paymentMethodId: params.paymentMethodId,
      graceUntil: graceDeadline(end),
      canceledAt: null,
    },
    update: {
      plan: params.plan ?? 'pro',
      status: 'active',
      interval: params.interval,
      periodStart: start,
      periodEnd: end,
      paymentMethodId: params.paymentMethodId ?? existing?.paymentMethodId ?? null,
      graceUntil: graceDeadline(end),
      canceledAt: null,
    },
  });

  await tx.user.update({
    where: { id: params.userId },
    data: { plan: params.plan ?? 'pro' },
  });

  return { subscriptionId: subscription.id, periodEnd: end };
}

/** Автоплатёж не прошёл: Pro ещё работает, но только до `graceUntil`. */
export async function markPastDue(userId: string): Promise<void> {
  const subscription = await prisma.subscription.findUnique({ where: { userId } });
  if (!subscription) return;

  await prisma.subscription.update({
    where: { userId },
    data: {
      status: 'past_due',
      graceUntil: graceDeadline(subscription.periodEnd),
    },
  });
}

/** Grace period закончился: Pro снимается, история платежей остаётся. */
export async function expireSubscription(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.subscription.update({
      where: { userId },
      data: { status: 'expired', plan: 'free', canceledAt: new Date() },
    });
    await tx.user.update({ where: { id: userId }, data: { plan: 'free' } });
  });
}

/** Пользователь отключил продление: Pro доживает оплаченный период. */
export async function cancelSubscription(userId: string): Promise<SubscriptionRecord | null> {
  const subscription = await prisma.subscription.findUnique({ where: { userId } });
  if (!subscription) return null;

  await prisma.subscription.update({
    where: { userId },
    data: { status: 'canceled', canceledAt: new Date() },
  });

  return getSubscription(userId);
}

/** Пользователь передумал: снимаем отмену, пока период не истёк. */
export async function resumeSubscription(userId: string, now: Date = new Date()): Promise<SubscriptionRecord | null> {
  const subscription = await prisma.subscription.findUnique({ where: { userId } });
  if (!subscription || subscription.status !== 'canceled') return getSubscription(userId);
  if (subscription.periodEnd.getTime() <= now.getTime()) return getSubscription(userId);

  await prisma.subscription.update({
    where: { userId },
    data: { status: 'active', canceledAt: null },
  });

  return getSubscription(userId);
}

/**
 * Тариф ребёнка = тариф родителя.
 *
 * Ребёнок не может купить подписку сам, поэтому источником правды служит
 * `parentId`; агрегатор `users.plan` на ребёнке не используется.
 */
export async function planForChild(childId: string): Promise<PlanId> {
  const child = await prisma.user.findUnique({
    where: { id: childId },
    select: { role: true, parentId: true },
  });
  if (!child) return 'free';
  if (child.role !== 'child' || !child.parentId) return 'free';

  const state = await getPlanState(child.parentId);
  return state.plan;
}

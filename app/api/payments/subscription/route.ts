import { z } from 'zod';
import { jsonOk, route } from '@/lib/api';
import { PaymentError } from '@/lib/payments/errors';
import { getPlanState, cancelSubscription, resumeSubscription } from '@/lib/subscriptions';
import { PLAN_LIMITS, PLAN_LABEL, PLAN_PRICES } from '@/lib/plans';
import { requireRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/security/audit';

export const dynamic = 'force-dynamic';

const actionSchema = z.object({ action: z.enum(['cancel', 'resume']) });

/** Состояние тарифа: план, лимиты, когда закончится Pro, можно ли отменить. */
export const GET = route(async () => {
  const user = await requireRole(['parent', 'admin']);
  const state = await getPlanState(user.id);

  return jsonOk({
    plan: state.plan,
    planLabel: PLAN_LABEL[state.plan],
    state: state.state,
    interval: state.interval,
    periodEnd: state.periodEnd?.toISOString() ?? null,
    graceUntil: state.graceUntil?.toISOString() ?? null,
    cancelAtPeriodEnd: state.state === 'canceled',
    limits: PLAN_LIMITS[state.plan],
    prices: PLAN_PRICES,
  });
});

/**
 * Отмена и возобновление продления.
 *
 * Отмена не снимает Pro сразу — пользователь уже заплатил за период, поэтому
 * доступ остаётся до `periodEnd`, автоплатёж просто не создаётся.
 */
export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = actionSchema.parse(await req.json());

  if (body.action === 'cancel') {
    const record = await cancelSubscription(user.id);
    if (!record) {
      throw new PaymentError(404, 'no_subscription', 'Подписки нет — отменять нечего');
    }
    await writeAuditLog({
      userId: user.id,
      actorRole: user.role,
      action: 'subscription_canceled',
      metadata: { periodEnd: record.periodEnd.toISOString() },
    });

    return jsonOk({
      ok: true,
      state: 'canceled',
      periodEnd: record.periodEnd.toISOString(),
      message: 'Продление отключено. Pro работает до конца оплаченного периода.',
    });
  }

  const record = await resumeSubscription(user.id);
  if (!record) {
    throw new PaymentError(404, 'no_subscription', 'Подписки нет — включите Pro оплатой');
  }
  await writeAuditLog({
    userId: user.id,
    actorRole: user.role,
    action: 'subscription_resumed',
    metadata: { periodEnd: record.periodEnd.toISOString() },
  });

  return jsonOk({
    ok: true,
    state: 'active',
    periodEnd: record.periodEnd.toISOString(),
    message: 'Продление снова включено.',
  });
});

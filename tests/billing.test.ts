import { describe, expect, it } from 'vitest';

import {
  GRACE_DAYS,
  PLAN_LIMITS,
  PLAN_PRICES,
  addMonths,
  formatAmount,
  graceDeadline,
  limitMessage,
  periodEnd,
  priceFor,
  resolvePlanState,
  type SubscriptionSnapshot,
} from '@/lib/plans';
import { enforceLimit, LimitExceededError } from '@/lib/limits';

/**
 * Тесты тарифной модели.
 *
 * Здесь важно проверить не «красивость» цены, а границы времени: от них зависит,
 * снимут ли у человека Pro на день раньше оплаченного срока. Все даты — с
 * часовым поясом не связаны (считаем в UTC), поэтому тесты детерминированы.
 */

const NOW = new Date('2026-12-06T00:00:00.000Z');

function subscription(overrides: Partial<SubscriptionSnapshot>): SubscriptionSnapshot {
  return {
    plan: 'pro',
    status: 'active',
    interval: 'month',
    periodStart: new Date('2026-11-06T00:00:00.000Z'),
    periodEnd: new Date('2026-12-06T00:00:00.000Z'),
    graceUntil: new Date('2026-12-09T00:00:00.000Z'),
    canceledAt: null,
    ...overrides,
  };
}

describe('период подписки', () => {
  it('месяц прибавляется календарно и не «переползает» через границу месяца', () => {
    // 31 января + 1 месяц: в феврале 31 числа нет, значит последний день февраля.
    expect(addMonths(new Date('2026-01-31T10:00:00.000Z'), 1).toISOString()).toBe('2026-02-28T10:00:00.000Z');
    expect(addMonths(new Date('2026-03-15T00:00:00.000Z'), 1).toISOString()).toBe('2026-04-15T00:00:00.000Z');
  });

  it('год — это календарный год, а не 365 дней', () => {
    expect(addMonths(new Date('2028-02-29T00:00:00.000Z'), 12).toISOString()).toBe('2029-02-28T00:00:00.000Z');
    expect(periodEnd(new Date('2026-12-06T00:00:00.000Z'), 'year').toISOString()).toBe('2027-12-06T00:00:00.000Z');
  });

  it('grace period — ровно 3 дня после конца оплаченного периода', () => {
    const end = new Date('2026-12-06T00:00:00.000Z');
    const grace = graceDeadline(end);
    expect(GRACE_DAYS).toBe(3);
    expect(grace.toISOString()).toBe('2026-12-09T00:00:00.000Z');
  });

  it('цена и формат суммы для ЮKassa — строка с двумя знаками', () => {
    expect(priceFor('month')).toBe(299);
    expect(priceFor('year')).toBe(2990);
    expect(PLAN_PRICES.year).toBe(2990);
    expect(formatAmount(299)).toBe('299.00');
    expect(formatAmount(2990)).toBe('2990.00');
  });
});

describe('resolvePlanState', () => {
  it('без подписки и без ручного Pro — бесплатный тариф', () => {
    const state = resolvePlanState({ manualPlan: 'free', subscription: null, now: NOW });
    expect(state.plan).toBe('free');
    expect(state.state).toBe('free');
    expect(state.limits).toEqual(PLAN_LIMITS.free);
  });

  it('прошлый ручной Pro (без подписки) уважается', () => {
    const state = resolvePlanState({ manualPlan: 'pro', subscription: null, now: NOW });
    expect(state.plan).toBe('pro');
    expect(state.state).toBe('active');
  });

  it('активная подписка внутри периода — Pro', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({ periodEnd: new Date('2026-12-20T00:00:00.000Z') }),
      now: NOW,
    });
    expect(state.plan).toBe('pro');
    expect(state.state).toBe('active');
    expect(state.cancelAtPeriodEnd).toBe(false);
  });

  it('конец периода пройден, но grace не истёк — Pro ещё работает', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({
        status: 'past_due',
        periodEnd: new Date('2026-12-05T00:00:00.000Z'),
        graceUntil: new Date('2026-12-08T00:00:00.000Z'),
      }),
      now: NOW,
    });
    expect(state.plan).toBe('pro');
    expect(state.state).toBe('grace');
    expect(state.graceUntil?.toISOString()).toBe('2026-12-08T00:00:00.000Z');
  });

  it('grace истёк — Pro снят, статус expired', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({
        status: 'past_due',
        periodEnd: new Date('2026-12-01T00:00:00.000Z'),
        graceUntil: new Date('2026-12-04T00:00:00.000Z'),
      }),
      now: NOW,
    });
    expect(state.plan).toBe('free');
    expect(state.state).toBe('expired');
  });

  it('пользователь отменил продление — Pro доживает до конца периода', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({
        status: 'canceled',
        canceledAt: new Date('2026-12-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-20T00:00:00.000Z'),
      }),
      now: NOW,
    });
    expect(state.plan).toBe('pro');
    expect(state.state).toBe('canceled');
    expect(state.cancelAtPeriodEnd).toBe(true);
  });

  it('отменённая подписка с истёкшим периодом — free/expired', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({
        status: 'canceled',
        canceledAt: new Date('2026-11-01T00:00:00.000Z'),
        periodEnd: new Date('2026-11-20T00:00:00.000Z'),
      }),
      now: NOW,
    });
    expect(state.plan).toBe('free');
    expect(state.state).toBe('expired');
  });

  it('expired в базе — Pro не возвращается сам', () => {
    const state = resolvePlanState({
      manualPlan: 'free',
      subscription: subscription({ status: 'expired' }),
      now: NOW,
    });
    expect(state.plan).toBe('free');
    expect(state.state).toBe('expired');
  });
});

describe('лимиты тарифа', () => {
  it('Free: 20 активов можно, 21-й — уже нет', () => {
    expect(() => enforceLimit({ key: 'assets', used: 19, plan: 'free' })).not.toThrow();
    expect(() => enforceLimit({ key: 'assets', used: 20, plan: 'free' })).toThrow(LimitExceededError);
  });

  it('Free: второй портфель запрещён, Pro — не ограничен', () => {
    expect(() => enforceLimit({ key: 'portfolios', used: 0, plan: 'free' })).not.toThrow();
    expect(() => enforceLimit({ key: 'portfolios', used: 1, plan: 'free' })).toThrow(/Оформите Pro/i);
    expect(() => enforceLimit({ key: 'portfolios', used: 4, plan: 'pro' })).not.toThrow();
  });

  it('ошибка несёт машинный код и данные для апгрейда', () => {
    try {
      enforceLimit({ key: 'portfolios', used: 1, plan: 'free' });
      throw new Error('должно было бросить');
    } catch (error) {
      expect(error).toBeInstanceOf(LimitExceededError);
      const violation = error as LimitExceededError;
      expect(violation.status).toBe(403);
      expect(violation.code).toBe('LIMIT_EXCEEDED');
      expect(violation.details).toMatchObject({
        limitKey: 'portfolios',
        limit: 1,
        used: 1,
        plan: 'free',
      });
    }
  });

  it('сообщения объясняют, что делать дальше', () => {
    expect(limitMessage('assets', 20, 'free')).toMatch(/20/);
    expect(limitMessage('assets', 20, 'free')).toMatch(/Pro/i);
    expect(limitMessage('portfolios', 1, 'free')).toMatch(/портфел/i);
  });

  it('детский режим привязан к тарифу: Free — только вводный курс', () => {
    expect(PLAN_LIMITS.free.childCourses).toBe('intro');
    expect(PLAN_LIMITS.pro.childCourses).toBe('all');
    expect(PLAN_LIMITS.free.demoTrades).toBe(3);
    expect(PLAN_LIMITS.pro.demoTrades).toBeNull();
  });
});

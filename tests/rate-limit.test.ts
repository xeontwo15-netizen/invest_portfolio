import { describe, expect, it, beforeEach } from 'vitest';

import {
  RATE_LIMIT_RULES,
  consumeRateLimit,
  peekRateLimit,
  resetRateLimits,
  rateLimitStoreSize,
} from '@/lib/security/rate-limit';

/**
 * Лимит — это защита, поэтому тесты фиксируют не только «считает», но и
 * граничные случаи: окно, независимость пользователей, восстановление после
 * окна и то, что исчерпанный лимит не «утекает» другому пользователю.
 */
describe('rate-limit: окно и лимиты', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('правила по умолчанию: 10 запросов в минуту для брокеров и импорта', () => {
    expect(RATE_LIMIT_RULES.brokers).toEqual({ limit: 10, windowMs: 60_000 });
    expect(RATE_LIMIT_RULES.imports).toEqual({ limit: 10, windowMs: 60_000 });
  });

  it('пропускает ровно limit запросов, следующая попытка отклоняется', () => {
    const now = 1_000_000;
    const results = Array.from({ length: 11 }, () => consumeRateLimit('brokers', 'user-1', undefined, now));

    expect(results.slice(0, 10).every((r) => r.allowed)).toBe(true);
    const denied = results[10];
    expect(denied?.allowed).toBe(false);
    expect(denied?.remaining).toBe(0);
    expect(denied?.retryAfterSec).toBe(60);
  });

  it('remaining уменьшается на каждом запросе', () => {
    const now = 2_000_000;
    const first = consumeRateLimit('brokers', 'user-2', undefined, now);
    const second = consumeRateLimit('brokers', 'user-2', undefined, now);

    expect(first.remaining).toBe(9);
    expect(second.remaining).toBe(8);
    expect(second.resetAt).toBe(first.resetAt);
  });

  it('разные пользователи не влияют друг на друга', () => {
    const now = 3_000_000;
    for (let i = 0; i < 10; i += 1) consumeRateLimit('imports', 'user-a', undefined, now);

    expect(consumeRateLimit('imports', 'user-a', undefined, now).allowed).toBe(false);
    expect(consumeRateLimit('imports', 'user-b', undefined, now).allowed).toBe(true);
  });

  it('после окна лимит восстанавливается', () => {
    const now = 4_000_000;
    for (let i = 0; i < 10; i += 1) consumeRateLimit('brokers', 'user-3', undefined, now);
    expect(consumeRateLimit('brokers', 'user-3', undefined, now).allowed).toBe(false);

    const afterWindow = now + RATE_LIMIT_RULES.brokers.windowMs + 1;
    const decision = consumeRateLimit('brokers', 'user-3', undefined, afterWindow);
    expect(decision.allowed).toBe(true);
    expect(decision.remaining).toBe(9);
  });

  it('peek не расходует квоту и возвращает null при отсутствии счётчика', () => {
    const now = 5_000_000;
    // Счётчика ещё нет — это «полная квота», а не нулевой остаток.
    expect(peekRateLimit('brokers', 'user-4', now)).toBeNull();

    consumeRateLimit('brokers', 'user-4', undefined, now);
    expect(peekRateLimit('brokers', 'user-4', now)?.remaining).toBe(9);

    // Повторные peek не двигают счётчик.
    peekRateLimit('brokers', 'user-4', now);
    expect(peekRateLimit('brokers', 'user-4', now)?.remaining).toBe(9);
  });

  it('ключи разных scope не пересекаются', () => {
    const now = 6_000_000;
    for (let i = 0; i < 10; i += 1) consumeRateLimit('brokers', 'same-user', undefined, now);

    expect(consumeRateLimit('brokers', 'same-user', undefined, now).allowed).toBe(false);
    expect(consumeRateLimit('imports', 'same-user', undefined, now).allowed).toBe(true);
  });

  it('кастомное правило применяется вместо предустановленного', () => {
    const now = 7_000_000;
    const rule = { limit: 2, windowMs: 1_000 };
    expect(consumeRateLimit('brokers', 'user-5', rule, now).allowed).toBe(true);
    expect(consumeRateLimit('brokers', 'user-5', rule, now).allowed).toBe(true);
    const third = consumeRateLimit('brokers', 'user-5', rule, now);
    expect(third.allowed).toBe(false);
    expect(third.limit).toBe(2);
  });

  it('хранилище не растёт бесконечно: reset очищает счётчики', () => {
    const now = 8_000_000;
    consumeRateLimit('brokers', 'user-6', undefined, now);
    expect(rateLimitStoreSize()).toBeGreaterThan(0);

    resetRateLimits();
    expect(rateLimitStoreSize()).toBe(0);
  });
});

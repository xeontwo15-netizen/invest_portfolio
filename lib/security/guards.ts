/**
 * Охранники (guards) уровня API: то, что должно произойти ДО обращения к
 * внешнему API или к файлу. Здесь живёт rate limiting, потому что он одинаков
 * для всех роутов и не должен копипаститься.
 */

import type { UserRole } from '@prisma/client';

import { ApiError } from '@/lib/api';
import { auditRequest } from '@/lib/security/audit';
import {
  consumeRateLimit,
  RATE_LIMIT_RULES,
  type RateLimitRule,
  type RateLimitScope,
} from '@/lib/security/rate-limit';

export type RateLimitActor = { id: string; role: UserRole };

/**
 * Проверить лимит и списать попытку.
 *
 * Ключ — идентификатор пользователя, а не IP: за одним офисным NAT могут сидеть
 * несколько человек, и наказывать всех за одного неправильно. Лимит по IP
 * работает отдельно в middleware как грубая защита от потока с одного адреса.
 *
 * Бросает ApiError 429 с Retry-After. Отдельного внимания заслуживает журнал:
 * событие пишется один раз на окно (иначе флуд сам создаст флуд в audit_log).
 */
export async function enforceRateLimit(
  request: Request,
  scope: RateLimitScope,
  actor: RateLimitActor,
  rule: RateLimitRule = RATE_LIMIT_RULES[scope],
): Promise<void> {
  const decision = consumeRateLimit(scope, actor.id, rule);

  if (decision.allowed) {
    if (decision.remaining === 0) {
      // Мягкий сигнал: лимит исчерпан, следующий запрос в окне получит 429.
      // В журнал не пишем — это ещё не нарушение.
      console.warn('[security] лимит исчерпан', { scope, role: actor.role });
    }
    return;
  }

  await auditRequest(request, {
    userId: actor.id,
    actorRole: actor.role,
    action: 'rate_limit_exceeded',
    metadata: { scope, limit: decision.limit, resetAt: new Date(decision.resetAt).toISOString() },
  });

  throw new ApiError(
    429,
    'rate_limit',
    `Слишком много запросов. Разрешено ${decision.limit} в минуту, повторите через ${decision.retryAfterSec} с.`,
    { scope, limit: decision.limit, retryAfterSec: decision.retryAfterSec },
    {
      'Retry-After': String(decision.retryAfterSec),
      'X-RateLimit-Limit': String(decision.limit),
      'X-RateLimit-Remaining': '0',
      'X-RateLimit-Reset': String(Math.ceil(decision.resetAt / 1000)),
    },
  );
}

/**
 * Область лимита по пути API. Вынесено в функцию, чтобы middleware и роуты
 * считали одинаково и не разъезжались в именах.
 */
export function rateLimitScopeForPath(pathname: string): RateLimitScope | null {
  if (pathname.startsWith('/api/brokers')) return 'brokers';
  if (pathname.startsWith('/api/import')) return 'imports';
  return null;
}

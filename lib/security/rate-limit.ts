/**
 * Rate limiting.
 *
 * Ограничение «10 запросов в минуту на пользователя» для обращений к брокерам
 * и к импорту отчётов. Почему в памяти процесса, а не в Redis: приложение
 * живёт на одной VM (см. docs/deployment.md), и внешний лимитер — лишняя точка
 * отказа. Ограничение честно работает в одном инстансе; при переходе на
 * несколько — заменить `store` на Redis (интерфейс уже позволяет, см. TODO).
 *
 * Модуль используется и в Node-рантайме (API-роуты), и в edge-рантайме
 * (middleware), поэтому здесь нет импортов из Node и нет обращений к БД.
 */

export type RateLimitRule = {
  /** Сколько запросов разрешено за окно. */
  limit: number;
  /** Длина окна в миллисекундах. */
  windowMs: number;
};

/**
 * Правила по областям. Брокеры дороже: каждый запрос — это поход в чужой API,
 * где нас могут забанить за частоту. Импорт — это разбор файла на CPU.
 */
export const RATE_LIMIT_RULES = {
  brokers: { limit: 10, windowMs: 60_000 },
  imports: { limit: 10, windowMs: 60_000 },
  /**
   * Детский режим: счётчик не про безопасность, а про «не долби кнопку».
   * Ребёнок охотно жмёт «Купить» десять раз подряд, а каждая сделка — это
   * запись в БД и запрос котировок, поэтому 30 действий в минуту достаточно
   * и при этом не мешает играть.
   */
  child: { limit: 30, windowMs: 60_000 },
  /**
   * Платежи: пользователь нажимает «Оплатить» один-два раза, а вот бот с
   * утёкшей сессией может открыть сотни платежей и засорить нам отчётность.
   * Пять попыток в минуту хватает даже при «не проходит карта — пробую другую».
   */
  payments: { limit: 5, windowMs: 60_000 },
} satisfies Record<string, RateLimitRule>;

export type RateLimitScope = keyof typeof RATE_LIMIT_RULES;

/** Правило по умолчанию для незнакомой области (fail-closed, но не строго). */
const FALLBACK_RULE: RateLimitRule = { limit: 30, windowMs: 60_000 };

export type RateLimitDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Момент, когда окно обнулится (мс epoch). */
  resetAt: number;
  /** Сколько секунд ждать до следующей попытки (для заголовка Retry-After). */
  retryAfterSec: number;
};

type Bucket = { count: number; resetAt: number };

/** Хранилище: ключ → счётчик в текущем окне. */
const store = new Map<string, Bucket>();

/** Потолок, чтобы чужой флуд с разными ключами не съел память процесса. */
const MAX_KEYS = 10_000;

/** Последняя уборка просроченных бакетов. */
let lastSweep = 0;
const SWEEP_INTERVAL_MS = 60_000;

function sweep(now: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, bucket] of store) {
    if (bucket.resetAt <= now) store.delete(key);
  }
  // Если после уборки всё ещё перебор — режем самые старые окна.
  if (store.size > MAX_KEYS) {
    const sorted = [...store.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    const excess = store.size - MAX_KEYS;
    for (let i = 0; i < excess; i += 1) {
      const entry = sorted[i];
      if (entry) store.delete(entry[0]);
    }
  }
}

/**
 * Списать одну попытку из окна.
 *
 * Семантика — фиксированное окно, а не «токен-бакет»: пользователю проще
 * объяснить «10 запросов в минуту», а нам — отдать понятный Retry-After.
 * Первый запрос в окне создаёт бакет; отказ не продлевает окно.
 */
export function consumeRateLimit(
  scope: RateLimitScope | (string & {}),
  identifier: string,
  rule?: RateLimitRule,
  now: number = Date.now(),
): RateLimitDecision {
  sweep(now);

  const effectiveRule = rule ?? RATE_LIMIT_RULES[scope as RateLimitScope] ?? FALLBACK_RULE;
  const key = `${scope}:${identifier}`;
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    const bucket: Bucket = { count: 1, resetAt: now + effectiveRule.windowMs };
    store.set(key, bucket);
    return {
      allowed: true,
      limit: effectiveRule.limit,
      remaining: Math.max(0, effectiveRule.limit - 1),
      resetAt: bucket.resetAt,
      retryAfterSec: 0,
    };
  }

  if (existing.count >= effectiveRule.limit) {
    return {
      allowed: false,
      limit: effectiveRule.limit,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit: effectiveRule.limit,
    remaining: Math.max(0, effectiveRule.limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSec: 0,
  };
}

/** Сколько осталось до сброса (для диагностики и тестов). */
export function peekRateLimit(
  scope: RateLimitScope | (string & {}),
  identifier: string,
  now: number = Date.now(),
): RateLimitDecision | null {
  const bucket = store.get(`${scope}:${identifier}`);
  if (!bucket || bucket.resetAt <= now) return null;
  const rule = RATE_LIMIT_RULES[scope as RateLimitScope] ?? FALLBACK_RULE;
  return {
    allowed: bucket.count < rule.limit,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - bucket.count),
    resetAt: bucket.resetAt,
    retryAfterSec:
      bucket.count >= rule.limit ? Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) : 0,
  };
}

/** Полный сброс — для тестов и для ручного «разлочить пользователя». */
export function resetRateLimits(): void {
  store.clear();
  lastSweep = 0;
}

/** Сколько ключей сейчас в памяти (диагностика утечек). */
export function rateLimitStoreSize(): number {
  return store.size;
}

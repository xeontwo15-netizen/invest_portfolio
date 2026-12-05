import type { BrokerErrorCode, BrokerResult } from '@/lib/brokers/types';

/**
 * Ошибки брокерского слоя. Отличие от обычного Error: у нас есть машинный код
 * и признак «повторять ли», поэтому route handler может решить, отдавать 502
 * или 401, а UI — показать «попробуйте позже» вместо «нет данных».
 */
export class BrokerError extends Error {
  readonly code: BrokerErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  readonly details?: unknown;

  constructor(
    code: BrokerErrorCode,
    message: string,
    options: { retryable?: boolean; status?: number; details?: unknown; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'BrokerError';
    this.code = code;
    this.retryable = options.retryable ?? (code === 'timeout' || code === 'network' || code === 'upstream');
    this.status = options.status;
    this.details = options.details;
  }
}

/** Человеческие формулировки: их видит пользователь в интерфейсе. */
const MESSAGES: Record<BrokerErrorCode, string> = {
  auth: 'Брокер отклонил токен. Переподключите счёт в настройках.',
  rate_limit: 'Брокер временно ограничил запросы. Данные обновятся позже.',
  timeout: 'Брокер не ответил вовремя.',
  network: 'Нет связи с API брокера.',
  upstream: 'Брокер вернул ошибку или неожиданный ответ.',
  config: 'Интеграция с брокером не настроена.',
  parse: 'Не удалось разобрать файл отчёта.',
  unsupported: 'Этот брокер не поддерживает запрошенную операцию.',
};

export function brokerErrorMessage(code: BrokerErrorCode): string {
  return MESSAGES[code];
}

export function isBrokerError(error: unknown): error is BrokerError {
  return error instanceof BrokerError;
}

export type CachedFallback<T> = { data: T; fetchedAt: string };

/**
 * Приводит любое исключение к типизированному BrokerResult и, если передан
 * снимок из кеша, кладёт его в `cachedData`. Это единственное место, где
 * исключения брокерского слоя превращаются в значения.
 */
export function toBrokerResult<T>(error: unknown, cached?: CachedFallback<T> | null): BrokerResult<T> {
  const parsed =
    error instanceof BrokerError
      ? error
      : new BrokerError('upstream', error instanceof Error ? error.message : String(error), { cause: error });

  const base = {
    success: false as const,
    error: `${MESSAGES[parsed.code]}${parsed.message && !MESSAGES[parsed.code].includes(parsed.message) ? ` (${parsed.message})` : ''}`,
    code: parsed.code,
    retryable: parsed.retryable,
  };

  if (!cached) return base;
  return { ...base, cachedData: cached.data, cachedAt: cached.fetchedAt };
}

/**
 * HTTP-статус для route handler: брокерская ошибка — это не 500 приложения,
 * а «плохой шлюз» или «нет прав», в зависимости от кода.
 */
export function brokerErrorStatus(error: unknown): number {
  if (!isBrokerError(error)) return 502;
  switch (error.code) {
    case 'auth':
      return error.status === 403 ? 403 : 401;
    case 'rate_limit':
      return 429;
    case 'timeout':
      return 504;
    case 'config':
      return 503;
    case 'unsupported':
      return 501;
    case 'parse':
      return 422;
    default:
      return 502;
  }
}

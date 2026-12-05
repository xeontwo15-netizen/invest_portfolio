import { BrokerError } from '@/lib/brokers/errors';

/**
 * HTTP-транспорт брокерских адаптеров: таймаут, ретраи с экспоненциальной
 * задержкой и джиттером, разбор статусов в типизированные ошибки.
 *
 * Почему именно так:
 *   - T-Invest API регулярно обрывает соединение на длинных выборках, Финам —
 *     молодой API с нестабильными 5xx, поэтому ретраи обязательны и живут в
 *     одном месте, а не в каждом адаптере;
 *   - 4xx (кроме 408/425/429) не повторяем: битый токен ретраями не лечится;
 *   - таймаут 10 с по умолчанию — компромисс: пользователь ждёт ответ на
 *     запрос «покажи портфель», но бесконечно висящий сокет недопустим.
 */

export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_RETRIES = 3;

const BASE_DELAY_MS = 400;
const MAX_DELAY_MS = 4_000;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const MAX_ERROR_BODY = 600;

export type HttpOptions = {
  method?: string;
  headers?: Record<string, string>;
  /** Объект сериализуется в JSON автоматически. */
  body?: unknown;
  /** application/x-www-form-urlencoded тело. */
  form?: URLSearchParams;
  timeoutMs?: number;
  /** Количество ПОВТОРОВ, не попыток: 3 → максимум 4 запроса. */
  retries?: number;
  signal?: AbortSignal;
  /** Метка для сообщений об ошибках: «alor.history», «tinkoff.GetPortfolio». */
  label?: string;
};

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffDelay(attempt: number): number {
  const exp = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  // Джиттер ±25 %: иначе сотня инстансов в кластере бьёт брокера синхронно.
  return Math.round(exp * (0.75 + Math.random() * 0.5));
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get('retry-after');
  if (!header) return null;
  const seconds = Number.parseInt(header, 10);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, Math.min(date - Date.now(), 30_000));
  return null;
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    return text.length > MAX_ERROR_BODY ? `${text.slice(0, MAX_ERROR_BODY)}…` : text;
  } catch {
    return '';
  }
}

function statusToError(status: number, label: string, body: string): BrokerError {
  if (status === 401 || status === 403) {
    return new BrokerError('auth', `${label}: HTTP ${status} ${body}`.trim(), { status, retryable: false });
  }
  if (status === 429) {
    return new BrokerError('rate_limit', `${label}: HTTP 429 ${body}`.trim(), { status, retryable: true });
  }
  return new BrokerError('upstream', `${label}: HTTP ${status} ${body}`.trim(), { status, retryable: false });
}

async function singleAttempt(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  label: string,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const forwardAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    // cache: 'no-store' — данные брокера не кешируем средствами fetch:
    // у нас собственный кеш снимков (lib/brokers/cache.ts) с метками времени.
    return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
  } catch (error) {
    if (externalSignal?.aborted) {
      throw new BrokerError('network', `${label}: запрос отменён`, { retryable: false, cause: error });
    }
    if (controller.signal.aborted) {
      throw new BrokerError('timeout', `${label}: нет ответа за ${timeoutMs} мс`, { cause: error });
    }
    throw new BrokerError('network', `${label}: ${error instanceof Error ? error.message : 'сетевая ошибка'}`, {
      cause: error,
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  }
}

/** Один вызов с ретраями. Возвращает Response со статусом 2xx. */
export async function fetchWithRetry(url: string, init: RequestInit, options: HttpOptions = {}): Promise<Response> {
  const label = options.label ?? `${init.method ?? 'GET'} ${new URL(url).pathname}`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;

  let lastError: BrokerError | null = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await singleAttempt(url, init, timeoutMs, label, options.signal);
      if (response.ok) return response;

      const error = statusToError(response.status, label, await readErrorBody(response));
      if (!RETRYABLE_STATUS.has(response.status)) throw error;
      lastError = error;
      if (attempt === retries) break;
      await sleep(retryAfterMs(response) ?? backoffDelay(attempt));
    } catch (error) {
      if (!(error instanceof BrokerError)) throw error;
      lastError = error;
      if (!error.retryable || attempt === retries) throw error;
      await sleep(backoffDelay(attempt));
    }
  }

  throw lastError ?? new BrokerError('upstream', `${label}: исчерпаны попытки`);
}

/** JSON-вызов: сериализует тело, ставит заголовки, разбирает ответ. */
export async function fetchJson<T>(url: string, options: HttpOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    ...options.headers,
  };

  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form.toString();
    headers['content-type'] ??= 'application/x-www-form-urlencoded';
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers['content-type'] ??= 'application/json';
  }

  const response = await fetchWithRetry(
    url,
    { method: options.method ?? (body ? 'POST' : 'GET'), headers, body },
    options,
  );

  const text = await response.text();
  if (!text) return undefined as T;

  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new BrokerError('upstream', `${options.label ?? url}: ответ не является JSON`, {
      details: text.slice(0, MAX_ERROR_BODY),
      cause: error,
    });
  }
}

/** Склейка базового URL и пути без двойных слэшей. */
export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

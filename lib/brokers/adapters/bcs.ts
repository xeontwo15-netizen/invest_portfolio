import { BrokerError } from '@/lib/brokers/errors';
import { fetchJson, joinUrl } from '@/lib/brokers/http';
import {
  asString,
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toTicker,
} from '@/lib/brokers/normalize';
import type {
  AdapterOptions,
  BrokerAdapter,
  BrokerAsset,
  BrokerCashflow,
  BrokerResult,
} from '@/lib/brokers/types';

/**
 * BCS Trade API — «переходный период», поэтому осторожно.
 *
 * Что известно на 2025–2026:
 *   - REST-сервисы разложены по поддоменам-сервисам вида
 *     `trade-api-bff-<домен>/api/v1/...`; исторический монолит `trade-api`
 *     ещё частично отвечает, но новые методы только в bff;
 *   - авторизация — OAuth2 client_credentials: клиентский ключ + секрет
 *     (выпускаются в кабинете BCS), токен короткоживущий;
 *   - лимиты отдаются по WebSocket:
 *     wss://ws.broker.ru/trade-api-bff-limit/api/v1/limits/ws
 *     (это единственный WS-канал, который здесь реализован: он осмыслен для
 *     маржинальных лимитов, в отличие от портфеля, который проще тянуть REST).
 *
 * Почему осторожно: контракт BFF-сервисов меняется, отдельные методы отдают
 * 501 «not implemented yet» на части контуров. Поэтому:
 *   - базовый URL и все пути вынесены в BCS_ENDPOINTS + переопределяются env;
 *   - ретраев меньше (1): на переходном контуре агрессивные ретраи только
 *     ухудшают положение;
 *   - ответы разбираются толерантно (массив / {data} / {items} / {positions});
 *   - если сервис ответил 501/404 — возвращаем BrokerError('unsupported'),
 *     UI покажет «брокер пока не поддерживает», а не «ошибка сервера».
 */

const BCS_ENDPOINTS = {
  base: 'https://api.broker.ru',
  token: '/trade-api-bff-auth/api/v1/token',
  portfolio: '/trade-api-bff-portfolio/api/v1/portfolio',
  operations: '/trade-api-bff-operations/api/v1/operations',
  limitsWs: 'wss://ws.broker.ru/trade-api-bff-limit/api/v1/limits/ws',
} as const;

const TIMEOUT_MS = 12_000;
const RETRIES = 1;

type Json = Record<string, unknown>;

export class BcsAdapter implements BrokerAdapter {
  readonly broker = 'bcs' as const;
  readonly type = 'api' as const;

  private token: { value: string; expiresAt: number } | null = null;

  constructor(private readonly options: AdapterOptions) {}

  private baseUrl(): string {
    return this.options.credentials.baseUrl ?? process.env.BCS_BASE_URL ?? BCS_ENDPOINTS.base;
  }

  // ------------------------------------------------------------------ auth --

  /**
   * Формат секрета: "client_id:client_secret" (как выдаёт кабинет BCS) или
   * готовый access_token, если пользователь уже обменял его сам.
   */
  private async accessToken(): Promise<string> {
    const { token } = this.options.credentials;
    if (!token) throw new BrokerError('config', 'BCS: не задан ключ API', { retryable: false });
    if (this.token && Date.now() < this.token.expiresAt) return this.token.value;

    const separator = token.indexOf(':');
    if (separator === -1) {
      // Похоже на уже готовый токен — используем как есть.
      return token;
    }

    const clientId = token.slice(0, separator);
    const clientSecret = token.slice(separator + 1);
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const form = new URLSearchParams({ grant_type: 'client_credentials' });

    const response = await fetchJson<{ access_token?: string; token?: string; expires_in?: number }>(
      joinUrl(this.baseUrl(), process.env.BCS_TOKEN_PATH ?? BCS_ENDPOINTS.token),
      {
        method: 'POST',
        form,
        headers: { authorization: `Basic ${basic}` },
        timeoutMs: TIMEOUT_MS,
        retries: RETRIES,
        label: 'bcs.token',
      },
    );

    const value = response.access_token ?? response.token;
    if (!value) throw new BrokerError('auth', 'BCS: OAuth не вернул access_token', { retryable: false });

    this.token = { value, expiresAt: Date.now() + (response.expires_in ?? 600) * 1000 };
    return value;
  }

  private async call<T>(path: string, query?: Record<string, string>): Promise<T> {
    const token = await this.accessToken();
    const url = new URL(joinUrl(this.baseUrl(), path));
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

    return fetchJson<T>(url.toString(), {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      timeoutMs: TIMEOUT_MS,
      retries: RETRIES,
      label: `bcs${new URL(url).pathname}`,
    });
  }

  // ------------------------------------------------------------ interface --

  async testConnection(): Promise<boolean> {
    try {
      await this.accessToken();
      return true;
    } catch (error) {
      console.warn('[bcs] testConnection:', error instanceof Error ? error.message : error);
      return false;
    }
  }

  async fetchPortfolio(): Promise<BrokerResult<BrokerAsset[]>> {
    const response = await this.call<unknown>(process.env.BCS_PORTFOLIO_PATH ?? BCS_ENDPOINTS.portfolio);
    const rows = pickList(response, ['positions', 'portfolio', 'assets', 'data', 'items']);

    const assets: BrokerAsset[] = [];
    for (const row of rows) {
      const record = asRecord(row);
      if (!record) continue;

      const symbol = asString(record.ticker) ?? asString(record.symbol) ?? asString(record.designation);
      const quantity = toDecimalString(record.quantity ?? record.qty ?? record.balance ?? record.amount);
      if (!symbol || quantity === null || Number(quantity) === 0) continue;

      const price = toDecimalString(record.price ?? record.lastPrice ?? record.currentPrice ?? record.marketPrice);
      const name = asString(record.name) ?? asString(record.shortName) ?? symbol;

      assets.push({
        externalId: asString(record.id) ?? asString(record.instrumentId) ?? asString(record.ticker) ?? symbol,
        ticker: toTicker(symbol) ?? symbol,
        isin: asString(record.isin) ?? undefined,
        type: toAssetType(record.type ?? record.instrumentType ?? record.securityType, name),
        name,
        currency: toCurrency(record.currency ?? record.currencyCode, 'RUB'),
        quantity,
        unit: 'pcs',
        lastPrice: price ?? undefined,
        lastValue:
          price !== null
            ? (Number(price) * Number(quantity)).toFixed(2)
            : toDecimalString(record.value ?? record.currentValue) ?? undefined,
        currencyOfPrice: toCurrency(record.currency ?? record.currencyCode, 'RUB'),
        metadata: {
          source: 'bcs',
          averagePrice: toDecimalString(record.averagePrice ?? record.avgPrice ?? record.entryPrice),
          accountId: this.options.credentials.accountId ?? undefined,
        },
      });
    }

    return { success: true, data: assets, fetchedAt: new Date().toISOString() };
  }

  async fetchOperations(from: Date, to: Date): Promise<BrokerResult<BrokerCashflow[]>> {
    const response = await this.call<unknown>(process.env.BCS_OPERATIONS_PATH ?? BCS_ENDPOINTS.operations, {
      dateFrom: from.toISOString(),
      dateTo: to.toISOString(),
    });
    const rows = pickList(response, ['operations', 'transactions', 'data', 'items']);

    const cashflows: BrokerCashflow[] = [];
    for (const row of rows) {
      const record = asRecord(row);
      if (!record) continue;

      const rawType = asString(record.operationType) ?? asString(record.type) ?? asString(record.kind);
      const type = toCashflowType(rawType);
      const isTrade = /buy|sell|покуп|продаж/i.test(rawType ?? '');
      if (type === 'other' && isTrade) continue;

      const amount = toDecimalString(record.amount ?? record.sum ?? record.value ?? record.payment);
      const date = toIsoDate(record.date ?? record.executedAt ?? record.tradeDate);
      if (amount === null || !date) continue;

      cashflows.push({
        externalId: asString(record.id) ?? asString(record.operationId) ?? `${rawType}:${date}:${amount}`,
        type,
        amount,
        currency: toCurrency(record.currency ?? record.currencyCode, 'RUB'),
        dateExpected: date,
        dateActual: date,
        status: 'received',
        note: asString(record.comment) ?? asString(record.description) ?? undefined,
        metadata: { source: 'bcs', operationType: rawType, ticker: asString(record.ticker) },
      });
    }

    return { success: true, data: cashflows, fetchedAt: new Date().toISOString() };
  }

  // ----------------------------------------------------------------- limits --

  /**
   * Один снимок лимитов по WS. Нужен именно WS: REST-снимок лимитов на
   * переходном контуре отдаёт устаревшие значения, а WS — актуальные.
   *
   * Требует Node >= 22 (глобальный WebSocket) или флаг --experimental-websocket
   * на Node 20. Если сокета нет — честно говорим 'unsupported', не притворяемся.
   */
  async readLimitsSnapshot(timeoutMs = 8_000): Promise<Record<string, unknown>> {
    const WebSocketCtor = typeof WebSocket !== 'undefined' ? WebSocket : undefined;
    if (!WebSocketCtor) {
      throw new BrokerError('unsupported', 'BCS limits WS требует Node >= 22 или флаг --experimental-websocket', {
        retryable: false,
      });
    }

    const token = await this.accessToken();
    const url = process.env.BCS_LIMITS_WS_URL ?? BCS_ENDPOINTS.limitsWs;

    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const socket = new WebSocketCtor(`${url}?token=${encodeURIComponent(token)}`);
      const timer = setTimeout(() => {
        socket.close();
        reject(new BrokerError('timeout', 'BCS limits WS: нет сообщения за отведённое время'));
      }, timeoutMs);

      const finish = (callback: () => void) => {
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // сокет мог уже закрыться — это нормально
        }
        callback();
      };

      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'subscribe', channels: ['limits'] }));
      };
      socket.onmessage = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(event.data)) as unknown;
          finish(() => resolve(asRecord(parsed) ?? { payload: parsed }));
        } catch (error) {
          finish(() => reject(new BrokerError('upstream', 'BCS limits WS: невалидный JSON', { cause: error })));
        }
      };
      socket.onerror = () => {
        finish(() => reject(new BrokerError('network', 'BCS limits WS: ошибка соединения')));
      };
    });
  }
}

function asRecord(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function pickList(value: unknown, keys: readonly string[]): unknown[] {
  if (Array.isArray(value)) return value;
  const record = asRecord(value);
  if (!record) return [];
  for (const key of keys) {
    const candidate = record[key];
    if (Array.isArray(candidate)) return candidate;
    if (typeof candidate === 'object' && candidate !== null) {
      const nested = pickList(candidate, keys);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

export function createBcsAdapter(options: AdapterOptions): BrokerAdapter {
  return new BcsAdapter(options);
}

/** Экспорт путей: их видно в docs/brokers.md и правит только интегратор. */
export const BCS_PATHS = BCS_ENDPOINTS;

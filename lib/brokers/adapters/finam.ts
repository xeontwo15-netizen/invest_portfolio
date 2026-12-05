import { BrokerError } from '@/lib/brokers/errors';
import { fetchJson, joinUrl } from '@/lib/brokers/http';
import {
  asString,
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toIsoDateTime,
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
 * Finam Trade API — gRPC + REST (grpc-gateway) + WebSocket.
 *
 * Честная оценка на 2025–2026: API молодой и меняется заметно чаще ALOR и
 * T-Invest. Поэтому здесь:
 *   - сессионный токен (JWT) получаем лениво и кешируем, а статический секрет
 *     в этом файле никогда не покидает сервер;
 *   - таймаут 15 с (у Финама длиннее холодный старт), 2 ретрая — не долбим
 *     нестабильный шлюз, но переживаем одиночный обрыв;
 *   - РАЗБОР ОТВЕТА ТОЛЕРАНТНЫЙ: принимаем и `data`, и `items`, и «плоский»
 *     массив — за время жизни API формы успели поменяться. Пути и формы
 *     собраны в FINAM_PATHS / FINAM_SHAPES: при смене контракта правится
 *     только этот блок, а не бизнес-логика.
 *   - WebSocket-подписка на котировки (market data) в каркасе не реализована
 *     сознательно: она нужна только для живого стакана, а не для портфеля.
 *     Для портфеля хватает снимка по расписанию.
 */

const PROD_BASE = 'https://api.finam.ru';

const FINAM_PATHS = {
  /** Обмен статического секрета API на JWT (сессия). */
  session: '/v1/sessions',
  accounts: '/v1/accounts',
  portfolio: (accountId: string) => `/v1/accounts/${encodeURIComponent(accountId)}/portfolio`,
  operations: (accountId: string) => `/v1/accounts/${encodeURIComponent(accountId)}/operations`,
} as const;

type Json = Record<string, unknown>;

export class FinamAdapter implements BrokerAdapter {
  readonly broker = 'finam' as const;
  readonly type = 'api' as const;

  private session: { token: string; expiresAt: number } | null = null;

  constructor(private readonly options: AdapterOptions) {}

  private baseUrl(): string {
    return this.options.credentials.baseUrl ?? PROD_BASE;
  }

  // ------------------------------------------------------------------ auth --

  private isJwt(token: string): boolean {
    return token.split('.').length === 3;
  }

  private async sessionToken(): Promise<string> {
    const { token } = this.options.credentials;
    if (!token) throw new BrokerError('config', 'Finam: не задан секрет API', { retryable: false });
    if (this.isJwt(token)) return token;
    if (this.session && Date.now() < this.session.expiresAt) return this.session.token;

    const response = await fetchJson<{ token?: string; access_token?: string; expires_in?: number }>(
      joinUrl(this.baseUrl(), FINAM_PATHS.session),
      {
        method: 'POST',
        body: { secret: token },
        timeoutMs: 15_000,
        retries: 2,
        label: 'finam.session',
      },
    );

    const accessToken = response.token ?? response.access_token;
    if (!accessToken) throw new BrokerError('auth', 'Finam: сессия не выдана (нет token)', { retryable: false });

    // JWT Финама живёт ограниченно; если expires_in не пришёл — 20 минут.
    this.session = { token: accessToken, expiresAt: Date.now() + (response.expires_in ?? 20 * 60) * 1000 };
    return accessToken;
  }

  private async get<T>(path: string, query?: Record<string, string>): Promise<T> {
    const token = await this.sessionToken();
    const url = new URL(joinUrl(this.baseUrl(), path));
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

    return fetchJson<T>(url.toString(), {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      timeoutMs: 15_000,
      retries: 2,
      label: `finam${new URL(url).pathname}`,
    });
  }

  // ------------------------------------------------------------ interface --

  async testConnection(): Promise<boolean> {
    try {
      const response = await this.get<unknown>(FINAM_PATHS.accounts);
      return pickList(response, ['accounts', 'data', 'items']).length > 0;
    } catch (error) {
      console.warn('[finam] testConnection:', error instanceof Error ? error.message : error);
      return false;
    }
  }

  async fetchPortfolio(): Promise<BrokerResult<BrokerAsset[]>> {
    const accountId = await this.resolveAccountId();
    const response = await this.get<unknown>(FINAM_PATHS.portfolio(accountId));
    const rows = pickList(response, ['positions', 'assets', 'portfolio', 'data', 'items']);

    const assets: BrokerAsset[] = [];
    for (const row of rows) {
      const record = asRecord(row);
      if (!record) continue;

      const symbol = asString(record.symbol) ?? asString(record.ticker) ?? asString(record.secid);
      const quantity = toDecimalString(record.quantity ?? record.qty ?? record.balance ?? record.amount);
      if (!symbol || quantity === null || Number(quantity) === 0) continue;

      const price = toDecimalString(record.price ?? record.current_price ?? record.last_price ?? record.lastPrice);
      const name = asString(record.name) ?? asString(record.short_name) ?? asString(record.display_name) ?? symbol;

      assets.push({
        externalId: asString(record.id) ?? asString(record.instrument_id) ?? symbol,
        ticker: toTicker(symbol) ?? symbol,
        isin: asString(record.isin) ?? undefined,
        type: toAssetType(record.type ?? record.instrument_type ?? record.security_type, name),
        name,
        currency: toCurrency(record.currency ?? record.currency_code, 'RUB'),
        quantity,
        unit: 'pcs',
        lastPrice: price ?? undefined,
        lastValue:
          price !== null
            ? (Number(price) * Number(quantity)).toFixed(2)
            : toDecimalString(record.value ?? record.current_value) ?? undefined,
        currencyOfPrice: toCurrency(record.currency ?? record.currency_code, 'RUB'),
        metadata: {
          source: 'finam',
          accountId,
          averagePrice: toDecimalString(record.average_price ?? record.avg_price ?? record.avgPrice),
        },
      });
    }

    return { success: true, data: assets, fetchedAt: new Date().toISOString() };
  }

  async fetchOperations(from: Date, to: Date): Promise<BrokerResult<BrokerCashflow[]>> {
    const accountId = await this.resolveAccountId();
    const response = await this.get<unknown>(FINAM_PATHS.operations(accountId), {
      start_time: from.toISOString(),
      end_time: to.toISOString(),
    });
    const rows = pickList(response, ['operations', 'trades', 'data', 'items']);

    const cashflows: BrokerCashflow[] = [];
    for (const row of rows) {
      const record = asRecord(row);
      if (!record) continue;

      const rawType = asString(record.operation_type) ?? asString(record.type) ?? asString(record.kind);
      const type = toCashflowType(rawType);
      // Сделки купли/продажи не являются денежным потоком портфеля.
      if (type === 'other' && !isIncomeLike(rawType)) continue;

      const amount = toDecimalString(record.amount ?? record.sum ?? record.value ?? record.payment);
      const date = toIsoDate(record.date ?? record.executed_at ?? record.trade_date ?? record.created_at);
      if (amount === null || !date) continue;

      cashflows.push({
        externalId: asString(record.id) ?? asString(record.operation_id) ?? `${rawType}:${date}:${amount}`,
        type,
        amount,
        currency: toCurrency(record.currency ?? record.currency_code, 'RUB'),
        dateExpected: date,
        dateActual: toIsoDate(record.executed_at ?? record.date) ?? date,
        status: 'received',
        note: asString(record.comment) ?? asString(record.description) ?? undefined,
        metadata: { source: 'finam', operationType: rawType, accountId, symbol: asString(record.symbol) },
      });
    }

    return { success: true, data: cashflows, fetchedAt: new Date().toISOString() };
  }

  // -------------------------------------------------------------- helpers --

  private async resolveAccountId(): Promise<string> {
    const configured = this.options.credentials.accountId;
    if (configured) return configured;

    const accounts = pickList(await this.get<unknown>(FINAM_PATHS.accounts), ['accounts', 'data', 'items']);
    for (const account of accounts) {
      const record = asRecord(account);
      const id = record ? (asString(record.account_id) ?? asString(record.id) ?? asString(record.code)) : null;
      if (id) return id;
    }
    throw new BrokerError('config', 'Finam: у секрета нет доступных счетов', { retryable: false });
  }
}

function asRecord(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

/** Достаём список из любого из известных ключей-обёрток. */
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

function isIncomeLike(raw: string | null): boolean {
  if (!raw) return false;
  const probe = raw.toLowerCase();
  return ['div', 'cupon', 'coupon', 'купо', 'дивиденд', 'interest', 'fee', 'tax', 'налог', 'komiss']
    .some((hint) => probe.includes(hint));
}

export function createFinamAdapter(options: AdapterOptions): BrokerAdapter {
  return new FinamAdapter(options);
}

/** WebSocket-контур Финама (market data) — задел на M4, не для портфеля. */
export const FINAM_WS_BASE = 'wss://api.finam.ru/ws';

/** Даты Финама приходят ISO — этот хелпер остаётся для не-ISO ответов. */
export const finamDate = (value: unknown): string | null =>
  toIsoDate(value) ?? toIsoDateTime(value)?.slice(0, 10) ?? null;

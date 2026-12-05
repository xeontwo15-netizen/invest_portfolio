import type { AssetType } from '@prisma/client';

import { BrokerError } from '@/lib/brokers/errors';
import { fetchJson, joinUrl, type HttpOptions } from '@/lib/brokers/http';
import {
  asString,
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toIsoDateTime,
  toNumber,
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
 * ALOR OpenAPI — приоритет №1.
 *
 * Почему первым: это единственный розничный API, который с 2021 года даёт
 * нормальный REST + WebSocket, документированный контур разработчика
 * (apidev.alor.ru) и не требует SDK. Для «учебного» подключения к портфелю
 * он зрелее остальных.
 *
 * Схема авторизации двухступенчатая:
 *   1. пользователь в ЛК ALOR выпускает refresh-токен (живёт долго);
 *   2. он меняется на JWT (живёт ~30 минут) в oauth.alor.ru/token;
 *   3. запросы к api.alor.ru идут с `Authorization: Bearer <JWT>`.
 * JWT кешируется в памяти процесса на время жизни — иначе каждый рендер
 * страницы делал бы лишний запрос в OAuth.
 *
 * ВАЖНО про пути: ALOR переехал с `/md/v2/clients/...` на `/md/v2/Clients/...`
 * (регистр сегмента), при этом часть старых путей ещё отвечает. Все пути
 * собраны в PATHS ниже — если брокер снова их поменяет, правится один объект.
 */

const PROD_BASE = 'https://api.alor.ru';
const TEST_BASE = 'https://apidev.alor.ru';
const OAUTH_BASE = 'https://oauth.alor.ru';

const PATHS = {
  portfolios: '/md/v2/Clients',
  positions: (exchange: string, portfolio: string) => `/md/v2/Clients/${exchange}/${portfolio}/positions`,
  history: (exchange: string, portfolio: string) => `/md/v2/Clients/${exchange}/${portfolio}/history`,
} as const;

type AlorPortfolioRef = { exchange: string; portfolio: string };

type AlorPosition = Record<string, unknown>;
type AlorHistoryItem = Record<string, unknown>;

/**
 * Типы операций ALOR (`oi` в history), которые являются ДЕНЕЖНЫМ ПОТОКОМ.
 * Сделки (TRADE/ORDER) сюда сознательно не входят: покупка бумаги — это не
 * доход и не расход портфеля, она меняет состав, а не cashflow. Себестоимость
 * появится в M3 отдельной сущностью Transaction.
 */
const OPERATION_MAP: Record<string, { kind: 'cashflow' | 'skip'; raw: string }> = {
  DIVIDEND: { kind: 'cashflow', raw: 'dividend' },
  DIVIDENDS: { kind: 'cashflow', raw: 'dividend' },
  COUPON: { kind: 'cashflow', raw: 'coupon' },
  AMORTIZATION: { kind: 'cashflow', raw: 'amortization' },
  FEE: { kind: 'cashflow', raw: 'fee' },
  COMMISSION: { kind: 'cashflow', raw: 'fee' },
  TAX: { kind: 'cashflow', raw: 'fee' },
  CASH_IN: { kind: 'cashflow', raw: 'deposit_topup' },
  CASH_OUT: { kind: 'cashflow', raw: 'withdrawal' },
  TRADE: { kind: 'skip', raw: 'trade' },
  ORDER: { kind: 'skip', raw: 'order' },
  STOPORDER: { kind: 'skip', raw: 'order' },
};

export class AlorAdapter implements BrokerAdapter {
  readonly broker = 'alor' as const;
  readonly type = 'api' as const;

  private jwt: { token: string; expiresAt: number } | null = null;

  constructor(private readonly options: AdapterOptions) {}

  // ------------------------------------------------------------------ auth --

  private get sandbox(): boolean {
    return Boolean(this.options.credentials.sandbox);
  }

  private baseUrl(): string {
    return this.options.credentials.baseUrl ?? (this.sandbox ? TEST_BASE : PROD_BASE);
  }

  private isJwt(token: string): boolean {
    // JWT = три base64url-сегмента; refresh-токен ALOR — нет.
    return token.split('.').length === 3;
  }

  private jwtExpiresAt(token: string): number {
    try {
      const payload = token.split('.')[1];
      if (!payload) return Date.now() + 25 * 60_000;
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number };
      return decoded.exp ? decoded.exp * 1000 : Date.now() + 25 * 60_000;
    } catch {
      return Date.now() + 25 * 60_000;
    }
  }

  private async accessToken(): Promise<string> {
    const { token, refreshToken } = this.options.credentials;

    // Пользователь мог сохранить сразу JWT — тогда обмен не нужен.
    if (this.isJwt(token) && (!refreshToken || Date.now() < this.jwtExpiresAt(token) - 60_000)) return token;

    if (this.jwt && Date.now() < this.jwt.expiresAt - 60_000) return this.jwt.token;

    const refresh = refreshToken ?? (this.isJwt(token) ? null : token);
    if (!refresh) {
      throw new BrokerError('config', 'ALOR: нужен refresh-токен из личного кабинета', { retryable: false });
    }

    const form = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh });
    const response = await fetchJson<{ access_token?: string; expires_in?: number }>(
      joinUrl(process.env.ALOR_OAUTH_URL ?? OAUTH_BASE, '/token'),
      { method: 'POST', form, label: 'alor.oauth', retries: 1, timeoutMs: 10_000 },
    );

    if (!response.access_token) throw new BrokerError('auth', 'ALOR: OAuth не вернул access_token', { retryable: false });

    this.jwt = {
      token: response.access_token,
      expiresAt: response.expires_in ? Date.now() + response.expires_in * 1000 : this.jwtExpiresAt(response.access_token),
    };
    return this.jwt.token;
  }

  private async request<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T> {
    const token = await this.accessToken();
    const url = new URL(joinUrl(this.baseUrl(), path));
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const options: HttpOptions = {
      headers: {
        authorization: `Bearer ${token}`,
        'x-alor-app': this.options.appName ?? 'invest-tracker',
      },
      // ALOR отдаёт историю пачками: длинные выборки медленнее, даём 15 с.
      timeoutMs: 15_000,
      retries: 2,
      label: `alor${new URL(url).pathname}`,
    };
    return fetchJson<T>(url.toString(), options);
  }

  // ------------------------------------------------------------ interface --

  async testConnection(): Promise<boolean> {
    try {
      await this.listPortfolios();
      return true;
    } catch (error) {
      // Контракт интерфейса: булево, без исключений. Причину увидит роут,
      // который отдельно вызовет fetchPortfolio и получит BrokerError.
      console.warn('[alor] testConnection:', error instanceof Error ? error.message : error);
      return false;
    }
  }

  async fetchPortfolio(): Promise<BrokerResult<BrokerAsset[]>> {
    const portfolio = await this.resolvePortfolio();
    const raw = await this.request<AlorPosition[] | { positions?: AlorPosition[] }>(PATHS.positions(portfolio.exchange, portfolio.portfolio));
    const positions = Array.isArray(raw) ? raw : (raw.positions ?? []);

    const assets: BrokerAsset[] = [];
    for (const position of positions) {
      const asset = this.toAsset(position, portfolio);
      if (asset) assets.push(asset);
    }

    return { success: true, data: assets, fetchedAt: new Date().toISOString() };
  }

  async fetchOperations(from: Date, to: Date): Promise<BrokerResult<BrokerCashflow[]>> {
    const portfolio = await this.resolvePortfolio();
    const raw = await this.request<AlorHistoryItem[] | { history?: AlorHistoryItem[]; items?: AlorHistoryItem[] }>(
      PATHS.history(portfolio.exchange, portfolio.portfolio),
      {
        start: Math.floor(from.getTime() / 1000) * 1000,
        end: Math.floor(to.getTime() / 1000) * 1000,
        limit: 1000,
      },
    );
    const items = Array.isArray(raw) ? raw : (raw.history ?? raw.items ?? []);

    const cashflows: BrokerCashflow[] = [];
    for (const item of items) {
      const cashflow = this.toCashflow(item, portfolio);
      if (cashflow) cashflows.push(cashflow);
    }

    return { success: true, data: cashflows, fetchedAt: new Date().toISOString() };
  }

  // ------------------------------------------------------------ mapping --

  private async listPortfolios(): Promise<AlorPortfolioRef[]> {
    const raw = await this.request<unknown>(PATHS.portfolios);
    const list = Array.isArray(raw)
      ? raw
      : typeof raw === 'object' && raw !== null && Array.isArray((raw as { portfolios?: unknown }).portfolios)
        ? ((raw as { portfolios: unknown[] }).portfolios)
        : [];

    return list.flatMap((entry) => {
      if (typeof entry === 'string') {
        // Строка вида "MOEX:SBER" или просто portfolio id.
        const [first, second] = entry.includes(':') ? entry.split(':') : ['MOEX', entry];
        return first && second ? [{ exchange: first, portfolio: second }] : [];
      }
      if (typeof entry !== 'object' || entry === null) return [];
      const record = entry as Record<string, unknown>;
      const exchange = asString(record.exchange) ?? 'MOEX';
      const portfolio = asString(record.portfolio) ?? asString(record.portfolioId) ?? asString(record.id);
      return portfolio ? [{ exchange, portfolio }] : [];
    });
  }

  private async resolvePortfolio(): Promise<AlorPortfolioRef> {
    const configured = this.options.credentials.accountId;
    if (configured) {
      const [maybeExchange, maybePortfolio] = configured.includes(':') ? configured.split(':') : [];
      return maybeExchange && maybePortfolio
        ? { exchange: maybeExchange, portfolio: maybePortfolio }
        : { exchange: 'MOEX', portfolio: configured };
    }

    const portfolios = await this.listPortfolios();
    const first = portfolios[0];
    if (!first) throw new BrokerError('config', 'ALOR: у токена нет доступных портфелей', { retryable: false });
    return first;
  }

  private toAsset(position: AlorPosition, portfolio: AlorPortfolioRef): BrokerAsset | null {
    const symbol = asString(position.symbol) ?? asString(position.ticker);
    const quantity = toDecimalString(position.qty ?? position.quantity ?? position.currentVolume ?? position.openVolume);
    if (!symbol || quantity === null || Number(quantity) === 0) return null;

    const price = toDecimalString(position.price ?? position.currentPrice ?? position.lastPrice);
    const avgPrice = toDecimalString(position.avgPrice ?? position.averagePrice ?? position.entryPrice);
    const value = price !== null ? (Number(price) * Number(quantity)).toFixed(2) : null;

    return {
      externalId: `${portfolio.exchange}:${symbol}`,
      ticker: toTicker(symbol) ?? symbol,
      type: toAssetType(position.type ?? position.instrumentType, asString(position.shortName) ?? symbol),
      name: asString(position.shortName) ?? asString(position.name) ?? symbol,
      currency: toCurrency(position.currency, 'RUB'),
      quantity,
      unit: 'pcs',
      lastPrice: price ?? undefined,
      lastValue: value ?? undefined,
      currencyOfPrice: toCurrency(position.currency, 'RUB'),
      metadata: {
        source: 'alor',
        exchange: portfolio.exchange,
        portfolio: portfolio.portfolio,
        avgPrice,
        unrealisedPl: toDecimalString(position.unrealisedPl ?? position.unrealizedPl),
        positionType: asString(position.positionType),
      },
    };
  }

  private toCashflow(item: AlorHistoryItem, portfolio: AlorPortfolioRef): BrokerCashflow | null {
    const operationType = (asString(item.oi) ?? asString(item.operationType) ?? '').toUpperCase();
    const mapped = OPERATION_MAP[operationType];
    if (!mapped || mapped.kind === 'skip') return null;

    const amount = toDecimalString(item.volume ?? item.amount ?? item.sum ?? item.price);
    const date = toIsoDate(item.date) ?? toIsoDateTime(item.date)?.slice(0, 10) ?? null;
    if (amount === null || !date) return null;

    const side = (asString(item.side) ?? '').toLowerCase();
    const signed = mapped.raw === 'fee' || mapped.raw === 'withdrawal' ? `-${Math.abs(Number(amount))}` : amount;

    return {
      externalId: asString(item.id) ?? `${portfolio.portfolio}:${operationType}:${date}:${amount}`,
      type: toCashflowType(mapped.raw),
      amount: side === 'sell' && mapped.raw === 'fee' ? signed : signed,
      currency: toCurrency(item.currency, 'RUB'),
      dateExpected: date,
      dateActual: date,
      status: 'received',
      note: asString(item.comment) ?? asString(item.symbol) ?? undefined,
      metadata: { source: 'alor', operationType, symbol: asString(item.symbol) },
    };
  }
}

export function createAlorAdapter(options: AdapterOptions): BrokerAdapter {
  return new AlorAdapter(options);
}

/** Экспорт для тестов/документации: какие типы операций превращаются в cashflow. */
export const ALOR_CASHFLOW_OPERATIONS = Object.entries(OPERATION_MAP)
  .filter(([, value]) => value.kind === 'cashflow')
  .map(([key]) => key);

/** Не используется рантаймом, но полезно знать: типы бумаг ALOR → AssetType. */
export const ALOR_INSTRUMENT_TYPES: AssetType[] = ['stock', 'bond', 'etf', 'other'];

import type { AssetType } from '@prisma/client';

import { BrokerError } from '@/lib/brokers/errors';
import { fetchJson, joinUrl, sleep, type HttpOptions } from '@/lib/brokers/http';
import {
  asString,
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toIsoDateTime,
  unitsNanoToDecimal,
} from '@/lib/brokers/normalize';
import type {
  AdapterOptions,
  BrokerAdapter,
  BrokerAsset,
  BrokerCashflow,
  BrokerResult,
} from '@/lib/brokers/types';

/**
 * T-Invest API (Т-Банк, ex-Тинькофф) — приоритет №1, но с оговорками.
 *
 * Реальность 2025–2026: публичный API живёт, но соединение рвётся на длинных
 * выборках, а часть методов отвечает 5xx при деградации кластера. Поэтому:
 *   - таймаут 10 с и 3 ретрая с экспоненциальной задержкой (lib/brokers/http.ts);
 *   - если API так и не ответил — роут отдаёт снимок из кеша (withSnapshotCache)
 *     с меткой «данные на вчера», а не пустой экран;
 *   - отчёт брокера (GetBrokerReport) асинхронный: generate → task_id → polling,
 *     иначе легко поймать таймаут на отчёте за год.
 *
 * gRPC-эндпоинты здесь вызываются через REST-трансляцию (grpc-gateway),
 * потому что отдельный gRPC-клиент в Next.js-роуте — лишняя зависимость и
 * лишний слой сериализации. Схема путей: /rest/<service>/<Method>.
 */

const PROD_BASE = 'https://invest-public-api.tinkoff.ru/rest';
const SANDBOX_BASE = 'https://sandbox-invest-public-api.tinkoff.ru/rest';

const API = 'tinkoff.public.invest.api.contract.v1';
const METHODS = {
  getAccounts: `/${API}.UsersService/GetAccounts`,
  getPortfolio: `/${API}.OperationsService/GetPortfolio`,
  getOperations: `/${API}.OperationsService/GetOperations`,
  getBrokerReport: `/${API}.OperationsService/GetBrokerReport`,
  getInstrumentBy: `/${API}.InstrumentsService/GetInstrumentBy`,
} as const;

const TIMEOUT_MS = 10_000;
const RETRIES = 3;
const REPORT_POLL_ATTEMPTS = 10;
const REPORT_POLL_DELAY_MS = 1_200;
/** Больше 30 инструментов за один синк именами не обогащаем: экономим лимиты. */
const NAME_LOOKUP_LIMIT = 30;

type Timestamp = { seconds?: string | number; nanos?: number };
type Quotation = { units?: string | number; nano?: number };
type MoneyValue = { currency?: string; units?: string | number; nano?: number };

type TinkoffAccount = { id?: string; name?: string; type?: string; status?: string; accessLevel?: string };
type TinkoffPosition = {
  figi?: string;
  instrumentUid?: string;
  instrumentType?: string;
  ticker?: string;
  classCode?: string;
  quantity?: Quotation;
  currentPrice?: MoneyValue;
  averagePositionPrice?: MoneyValue;
  expectedYield?: Quotation;
  currentNano?: number;
  blocked?: boolean;
};
type TinkoffOperation = {
  id?: string;
  type?: string;
  date?: Timestamp;
  currency?: string;
  payment?: MoneyValue;
  price?: MoneyValue;
  quantity?: string | number;
  figi?: string;
  instrumentUid?: string;
  description?: string;
  state?: string;
};

const OPERATION_MAP: Record<string, { raw: string; skip?: boolean }> = {
  OPERATION_TYPE_DIVIDEND: { raw: 'dividend' },
  OPERATION_TYPE_COUPON: { raw: 'coupon' },
  OPERATION_TYPE_AMORTIZATION: { raw: 'amortization' },
  OPERATION_TYPE_TAX: { raw: 'fee' },
  OPERATION_TYPE_BROKER_FEE: { raw: 'fee' },
  OPERATION_TYPE_SERVICE_FEE: { raw: 'fee' },
  OPERATION_TYPE_MARGIN_FEE: { raw: 'fee' },
  OPERATION_TYPE_OVERNIGHT: { raw: 'interest' },
  OPERATION_TYPE_INREPO: { raw: 'interest' },
  OPERATION_TYPE_INPUT: { raw: 'deposit_topup' },
  OPERATION_TYPE_OUTPUT: { raw: 'withdrawal' },
  // Сделки и переводы бумаг — не доход/расход портфеля.
  OPERATION_TYPE_BUY: { raw: 'buy', skip: true },
  OPERATION_TYPE_BUY_CARD: { raw: 'buy', skip: true },
  OPERATION_TYPE_SELL: { raw: 'sell', skip: true },
  OPERATION_TYPE_SELL_CARD: { raw: 'sell', skip: true },
};

export class TinkoffAdapter implements BrokerAdapter {
  readonly broker = 'tinkoff' as const;
  readonly type = 'api' as const;

  constructor(private readonly options: AdapterOptions) {}

  private baseUrl(): string {
    if (this.options.credentials.baseUrl) return this.options.credentials.baseUrl;
    return this.options.credentials.sandbox ? SANDBOX_BASE : PROD_BASE;
  }

  private async call<T>(method: string, body: unknown, label: string, extra?: Partial<HttpOptions>): Promise<T> {
    const { token } = this.options.credentials;
    if (!token) throw new BrokerError('config', 'T-Invest: не задан токен', { retryable: false });

    return fetchJson<T>(joinUrl(this.baseUrl(), method), {
      method: 'POST',
      body: body ?? {},
      headers: {
        authorization: `Bearer ${token}`,
        'x-app-name': this.options.appName ?? 'invest-tracker',
        'x-app-version': '0.1.0',
      },
      timeoutMs: TIMEOUT_MS,
      retries: RETRIES,
      label,
      ...extra,
    });
  }

  // ------------------------------------------------------------ interface --

  async testConnection(): Promise<boolean> {
    try {
      const accounts = await this.accounts();
      return accounts.length > 0;
    } catch (error) {
      console.warn('[tinkoff] testConnection:', error instanceof Error ? error.message : error);
      return false;
    }
  }

  async fetchPortfolio(): Promise<BrokerResult<BrokerAsset[]>> {
    const accountId = await this.resolveAccountId();
    const response = await this.call<{ positions?: TinkoffPosition[]; totalAmountPortfolio?: MoneyValue }>(
      METHODS.getPortfolio,
      { accountId, currency: 'RUB' },
      'tinkoff.GetPortfolio',
    );

    const positions = response.positions ?? [];
    const names = await this.resolveNames(positions);
    const assets: BrokerAsset[] = [];

    for (const position of positions) {
      const quantity = unitsNanoToDecimal(position.quantity?.units, position.quantity?.nano);
      const ticker = asString(position.ticker);
      const uid = asString(position.instrumentUid) ?? asString(position.figi);
      if (!uid || quantity === null || Number(quantity) === 0) continue;

      const price = unitsNanoToDecimal(position.currentPrice?.units, position.currentPrice?.nano);
      const averagePrice = unitsNanoToDecimal(
        position.averagePositionPrice?.units,
        position.averagePositionPrice?.nano,
      );
      const name = names.get(uid) ?? ticker ?? uid;

      assets.push({
        externalId: uid,
        ticker: ticker ?? undefined,
        isin: undefined,
        type: this.instrumentType(position.instrumentType, name),
        name,
        currency: toCurrency(position.currentPrice?.currency, 'RUB'),
        quantity,
        unit: 'pcs',
        lastPrice: price ?? undefined,
        lastValue: price !== null ? (Number(price) * Number(quantity)).toFixed(2) : undefined,
        currencyOfPrice: toCurrency(position.currentPrice?.currency, 'RUB'),
        metadata: {
          source: 'tinkoff',
          figi: position.figi,
          instrumentUid: uid,
          classCode: position.classCode,
          instrumentType: position.instrumentType,
          averagePositionPrice: averagePrice,
          expectedYield: unitsNanoToDecimal(position.expectedYield?.units, position.expectedYield?.nano),
        },
      });
    }

    return { success: true, data: assets, fetchedAt: new Date().toISOString() };
  }

  async fetchOperations(from: Date, to: Date): Promise<BrokerResult<BrokerCashflow[]>> {
    const accountId = await this.resolveAccountId();
    const response = await this.call<{ operations?: TinkoffOperation[] }>(
      METHODS.getOperations,
      {
        accountId,
        from: toTimestamp(from),
        to: toTimestamp(to),
        state: 'OPERATION_STATE_EXECUTED',
      },
      'tinkoff.GetOperations',
    );

    const cashflows: BrokerCashflow[] = [];
    for (const operation of response.operations ?? []) {
      const mapped = operation.type ? OPERATION_MAP[operation.type] : undefined;
      if (!mapped || mapped.skip) continue;

      const amount = unitsNanoToDecimal(operation.payment?.units, operation.payment?.nano);
      const date = timestampToIso(operation.date);
      if (amount === null || !date) continue;

      cashflows.push({
        externalId: asString(operation.id) ?? `${operation.type}:${date}:${amount}`,
        type: toCashflowType(mapped.raw),
        amount,
        currency: toCurrency(operation.payment?.currency ?? operation.currency, 'RUB'),
        dateExpected: date,
        dateActual: date,
        status: 'received',
        note: asString(operation.description) ?? undefined,
        metadata: { source: 'tinkoff', operationType: operation.type, figi: operation.figi },
      });
    }

    return { success: true, data: cashflows, fetchedAt: new Date().toISOString() };
  }

  /**
   * Асинхронный отчёт брокера: generate → task_id → polling.
   * Не часть BrokerAdapter: отчёт — это справка/выписка, её разбирает слой
   * парсеров (lib/brokers/parsers), а не адаптер портфеля.
   */
  async fetchBrokerReport(from: Date, to: Date): Promise<{ taskId: string; ready: boolean; report?: unknown }> {
    const accountId = await this.resolveAccountId();

    const generated = await this.call<{ generateBrokerReportResponse?: { taskId?: string }; taskId?: string }>(
      METHODS.getBrokerReport,
      { generateBrokerReportRequest: { accountId, from: toTimestamp(from), to: toTimestamp(to) } },
      'tinkoff.GetBrokerReport.generate',
    );
    const taskId = generated.generateBrokerReportResponse?.taskId ?? generated.taskId;
    if (!taskId) throw new BrokerError('upstream', 'T-Invest: отчёт не поставлен в очередь (нет task_id)');

    for (let attempt = 0; attempt < REPORT_POLL_ATTEMPTS; attempt += 1) {
      await sleep(REPORT_POLL_DELAY_MS * (attempt === 0 ? 1 : 1.5));

      const page = await this.call<{
        getBrokerReportResponse?: { brokerReport?: unknown; taskId?: string };
        brokerReport?: unknown;
      }>(
        METHODS.getBrokerReport,
        { getBrokerReportRequest: { taskId, page: 1 } },
        'tinkoff.GetBrokerReport.get',
        // Пока отчёт готовится, API отвечает ошибкой «report is not ready» —
        // такой ответ не должен съедать общий лимит ретраев запроса.
        { retries: 0 },
      ).catch((error: unknown) => {
        if (error instanceof BrokerError && error.code === 'upstream') return null;
        throw error;
      });

      const report = page?.getBrokerReportResponse?.brokerReport ?? page?.brokerReport;
      if (report) return { taskId, ready: true, report };
    }

    return { taskId, ready: false };
  }

  // -------------------------------------------------------------- helpers --

  private async accounts(): Promise<TinkoffAccount[]> {
    const response = await this.call<{ accounts?: TinkoffAccount[] }>(METHODS.getAccounts, {}, 'tinkoff.GetAccounts');
    const accounts = response.accounts ?? [];
    // Только брокерские счета: ИИС/инвесткопилка приходят тем же списком,
    // но с другим type — на портфель это не влияет, берём все.
    return accounts.filter((account) => Boolean(account.id));
  }

  private async resolveAccountId(): Promise<string> {
    const configured = this.options.credentials.accountId;
    if (configured) return configured;

    const accounts = await this.accounts();
    const first = accounts[0]?.id;
    if (!first) throw new BrokerError('config', 'T-Invest: у токена нет доступных счетов', { retryable: false });
    return first;
  }

  /** Имена бумаг: GetPortfolio их не отдаёт, добираем точечно и не критично. */
  private async resolveNames(positions: TinkoffPosition[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const targets = positions
      .filter((position) => position.instrumentUid)
      .slice(0, NAME_LOOKUP_LIMIT);

    await Promise.all(
      targets.map(async (position) => {
        const uid = position.instrumentUid as string;
        try {
          const response = await this.call<{ instrument?: { name?: string; ticker?: string } }>(
            METHODS.getInstrumentBy,
            { idType: 'INSTRUMENT_ID_TYPE_UID', classCode: '', id: uid },
            'tinkoff.GetInstrumentBy',
            { retries: 0, timeoutMs: 5_000 },
          );
          const name = asString(response.instrument?.name);
          if (name) result.set(uid, name);
        } catch {
          // Не смогли — покажем тикер. Это не повод валить портфель.
        }
      }),
    );

    return result;
  }

  private instrumentType(raw: string | undefined, name: string): AssetType {
    switch (raw) {
      case 'INSTRUMENT_TYPE_SHARE':
        return 'stock';
      case 'INSTRUMENT_TYPE_BOND':
        return 'bond';
      case 'INSTRUMENT_TYPE_ETF':
        return 'etf';
      case 'INSTRUMENT_TYPE_CURRENCY':
        return 'other';
      default:
        return toAssetType(undefined, name);
    }
  }
}

function toTimestamp(date: Date): Timestamp {
  const seconds = Math.floor(date.getTime() / 1000);
  return { seconds: String(seconds), nanos: 0 };
}

function timestampToIso(value: Timestamp | undefined): string | null {
  if (!value?.seconds) return null;
  const ms = Number(value.seconds) * 1000;
  if (!Number.isFinite(ms)) return null;
  return toIsoDate(ms) ?? toIsoDateTime(ms)?.slice(0, 10) ?? null;
}

export function createTinkoffAdapter(options: AdapterOptions): BrokerAdapter {
  return new TinkoffAdapter(options);
}

/** Отдельная фабрика для отчёта: роут /api/brokers/tinkoff/report. */
export function createTinkoffReportClient(options: AdapterOptions): TinkoffAdapter {
  return new TinkoffAdapter(options);
}

export const TINKOFF_CASHFLOW_OPERATIONS = Object.entries(OPERATION_MAP)
  .filter(([, value]) => !value.skip)
  .map(([key]) => key);

/** Денежное значение T-Invest → decimal: экспорт для парсеров отчётов. */
export const tinkoffMoney = (value?: MoneyValue): string | null =>
  unitsNanoToDecimal(value?.units, value?.nano) ?? toDecimalString(value?.units);

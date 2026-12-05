import type { AssetType, CashflowStatus, CashflowType, Currency } from '@prisma/client';

/**
 * Контракт интеграции с брокерами.
 *
 * Единственное, что знает остальное приложение, — `BrokerAdapter` и
 * `BrokerResult`. Всё, что внутри адаптера (REST vs gRPC-gateway, ретраи,
 * парсинг денег в int64/units+nano), наружу не протекает.
 *
 * Правила слоя (см. docs/brokers.md):
 *   1. Токены живут только на сервере и только в расшифрованном виде внутри
 *      вызова адаптера — в ответы API они не попадают никогда.
 *   2. Любая ошибка брокера возвращается как `{ success: false }`, а не
 *      исключение: экран ломается от исключения, а от BrokerResult — нет.
 *   3. Неудачный запрос не должен оставлять пользователя без данных: если есть
 *      прошлый успешный снимок, он приходит в `cachedData` с меткой времени.
 */

export type BrokerKind = 'alor' | 'tinkoff' | 'finam' | 'bcs' | 'sber' | 'vtb' | 'alfa' | 'other';

/** api — живой REST/WS, parser — разбор выгрузки из ЛК (с согласия клиента). */
export type AdapterType = 'api' | 'parser';

export type BrokerErrorCode =
  /** нет/просрочен токен, 401/403 */
  | 'auth'
  /** 429 или сработал лимит запросов */
  | 'rate_limit'
  /** превышен таймаут запроса */
  | 'timeout'
  /** сеть/DNS/TLS, соединение не установилось */
  | 'network'
  /** 5xx, неожиданный формат ответа */
  | 'upstream'
  /** адаптер не настроен: нет базового URL, нет ключей */
  | 'config'
  /** файл отчёта не разобран/битый */
  | 'parse'
  /** операция не поддерживается брокером */
  | 'unsupported';

export type BrokerAsset = {
  /** Идентификатор бумаги у брокера (символ, ISIN, номер договора). */
  externalId: string;
  ticker?: string;
  isin?: string;
  type: AssetType;
  subtype?: string;
  name: string;
  currency: Currency;
  /** Decimal-строка: количество дробное (крипта, дроби акций). */
  quantity: string;
  unit: string;
  /** Источник оценки — брокер даёт стоимость «сейчас», но в Asset она не едет. */
  lastPrice?: string;
  lastValue?: string;
  currencyOfPrice?: Currency;
  metadata?: Record<string, unknown>;
};

export type BrokerCashflow = {
  externalId: string;
  /** Маппинг «тип операции брокера → CashflowType» делается в адаптере. */
  type: CashflowType;
  /** Decimal-строка; отрицательные — списания (комиссии, налоги, вывод). */
  amount: string;
  currency: Currency;
  dateExpected: string;
  dateActual?: string;
  status: CashflowStatus;
  note?: string;
  metadata?: Record<string, unknown>;
};

export type BrokerResult<T> =
  | { success: true; data: T; cached?: boolean; fetchedAt?: string }
  | {
      success: false;
      error: string;
      code: BrokerErrorCode;
      retryable?: boolean;
      /** Данные последнего успешного синка — показываем как «данные на вчера». */
      cachedData?: T;
      cachedAt?: string;
    };

export interface BrokerAdapter {
  readonly broker: BrokerKind;
  readonly type: AdapterType;
  /** Лёгкий запрос «жив ли токен»: не тянет портфель целиком. */
  testConnection(): Promise<boolean>;
  fetchPortfolio(): Promise<BrokerResult<BrokerAsset[]>>;
  fetchOperations(from: Date, to: Date): Promise<BrokerResult<BrokerCashflow[]>>;
}

/** Расшифрованные (уже в памяти сервера) данные подключения. */
export type BrokerCredentials = {
  token: string;
  refreshToken?: string | null;
  /** Номер счёта/портфеля у брокера: почти у всех API обязателен. */
  accountId?: string | null;
  /** Переопределение базового URL: тестовый контур, sandbox, VPN-прокси. */
  baseUrl?: string | null;
  /** Гоняем те же вызовы по sandbox-контуру брокера. */
  sandbox?: boolean;
};

/** То, что передаётся в фабрику адаптеров. connectionId нужен для кеша. */
export type AdapterOptions = {
  credentials: BrokerCredentials;
  connectionId?: string;
  /** ISO-строка, свой User-Agent — брокеры просят идентифицировать приложение. */
  appName?: string;
};

import type { BrokerKind } from '@/lib/brokers/types';

/**
 * Типы для импорта отчётов брокеров.
 *
 * Главная идея: брокер описывается не кодом, а **декларативной схемой**
 * (набор синонимов заголовков колонок). Добавить нового брокера-парсера =
 * добавить конфиг в lib/brokers/parsers/configs, не трогая разбор CSV/Excel.
 */

/** Роли колонок, которые интересны импорту. */
export const COLUMN_ROLES = [
  'ticker',
  'isin',
  'name',
  'type',
  'currency',
  'quantity',
  'price',
  'value',
  'date',
  'operationType',
  'amount',
  'commission',
  'note',
] as const;

export type ColumnRole = (typeof COLUMN_ROLES)[number];

/** Роль → заголовок колонки в файле. Задаётся пользователем в предпросмотре. */
export type ColumnMapping = Partial<Record<ColumnRole, string>>;

/**
 * Схема брокера.
 *
 * `aliases` — нормальные заголовки, которые встречаются в выгрузках. Регистр,
 * пробелы, «ё» и кавычки нормализуются при сравнении (см. normalizeHeader),
 * поэтому писать все варианты не нужно — только разные по смыслу.
 *
 * `delimiter`/`encoding` — подсказки, а не жёсткие требования: CSV
 * определяется автоматически, кодировка проверяется по валидности UTF-8.
 */
export type ReportSchema = {
  broker: BrokerKind;
  label: string;
  /** Подсказка для автоопределения разделителя. */
  delimiter?: string;
  /** Кодировка, в которой брокер обычно отдаёт файл. */
  encoding?: 'utf-8' | 'windows-1251';
  /** Рабочий лист Excel (по умолчанию первый непустой). */
  sheet?: string;
  /** Сколько строк «шапки» пропускать принудительно (0 — ищем сами). */
  skipRows?: number;
  aliases: Record<ColumnRole, readonly string[]>;
  /** Заполняет пробелы в маппинге, если заголовков не нашлось. */
  defaults?: ColumnMapping;
  /** Значения, которые в колонке типа операции означают «денежный поток». */
  cashflowTypeHint?: Record<string, string>;
};

export type RowError = {
  /** Номер строки в исходном файле, 1-based — так пользователь её найдёт. */
  row: number;
  column?: string;
  message: string;
};

export type ParseStats = {
  totalRows: number;
  assetRows: number;
  cashflowRows: number;
  skippedRows: number;
};

export type ParseResult = {
  broker: BrokerKind;
  format: 'csv' | 'excel' | 'html';
  columns: string[];
  detectedMapping: ColumnMapping;
  mapping: ColumnMapping;
  assets: BrokerAssetLike[];
  cashflows: BrokerCashflowLike[];
  errors: RowError[];
  /** true — ошибок больше лимита, список обрезан. */
  errorsTruncated: boolean;
  stats: ParseStats;
};

/**
 * Локальные «сырые» типы результата парсера. Повторяют BrokerAsset /
 * BrokerCashflow, но без привязки к адаптерам — парсер не импортирует адаптеры,
 * а роут сам превращает их в prisma-записи.
 */
export type BrokerAssetLike = {
  externalId: string;
  ticker?: string;
  isin?: string;
  type: string;
  name: string;
  currency: string;
  quantity: string;
  unit: string;
  lastPrice?: string;
  lastValue?: string;
  metadata: Record<string, unknown>;
};

export type BrokerCashflowLike = {
  externalId: string;
  type: string;
  amount: string;
  currency: string;
  dateExpected: string;
  dateActual?: string;
  status: string;
  note?: string;
  metadata: Record<string, unknown>;
};

export type ParseReportInput = {
  /** Имя файла — нужно для формата и подсказки брокера. */
  filename: string;
  /** MIME из multipart; может быть application/octet-stream. */
  mimeType?: string;
  /** Содержимое файла (до 10 МБ, проверяется вызывающим). */
  buffer: Buffer;
  /** Если брокер известен из подключения — схема берётся сразу. */
  broker?: BrokerKind;
  /** Пользовательская правка маппинга из предпросмотра. */
  mapping?: ColumnMapping;
};

/** Предел размера файла — 10 МБ (требование ТЗ). */
export const MAX_REPORT_BYTES = 10 * 1024 * 1024;

/** Сколько ошибок строк отдаём наружу, чтобы ответ не разросся. */
export const MAX_ROW_ERRORS = 50;

/** Сколько колонок максимум смотрим (защита от «мусорных» таблиц). */
export const MAX_COLUMNS = 60;

/** Сколько первых строк сканируем в поисках шапки. */
export const HEADER_SCAN_ROWS = 40;

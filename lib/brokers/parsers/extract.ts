import {
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toTicker,
} from '@/lib/brokers/normalize';
import { resolveMapping, detectHeader } from './mapping';
import {
  MAX_COLUMNS,
  MAX_ROW_ERRORS,
  type BrokerAssetLike,
  type BrokerCashflowLike,
  type ColumnMapping,
  type ColumnRole,
  type ParseResult,
  type ReportSchema,
  type RowError,
} from './types';

/**
 * Извлечение записей из уже разобранной таблицы (массив строк).
 *
 * CSV и Excel дают одинаковую «таблицу», поэтому вся бизнес-логика разбора —
 * здесь, один раз. Парсеры формата отвечают только за чтение файла.
 *
 * Ключевые решения:
 *   - строка с ошибкой НЕ прерывает разбор: пишем RowError и идём дальше;
 *   - ошибки обрезаются до MAX_ROW_ERRORS, но счётчик полный (`errorsTruncated`);
 *   - повторяющиеся шапки внутри таблицы (Excel-отчёты Сбера любят это делать
 *     на каждом листе/блоке) распознаются и пропускаются, а не считаются ошибкой;
 *   - номер строки в ошибке — строка исходного файла (1-based), а не индекс в
 *     массиве: пользователь ищет именно по номеру в Excel.
 */

export type Table = {
  /** Строки таблицы как есть: ячейки могут быть строками, числами, null. */
  rows: unknown[][];
  /** Номер первой строки `rows[0]` в исходном файле (1-based). */
  firstRowNumber: number;
};

export type ExtractInput = {
  table: Table;
  schema: ReportSchema;
  /** Правка маппинга от пользователя (роль → заголовок). */
  userMapping?: ColumnMapping;
};

const CELL_TEXT_LIMIT = 60;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function short(value: unknown): string {
  const text = cellText(value);
  return text.length > CELL_TEXT_LIMIT ? `${text.slice(0, CELL_TEXT_LIMIT)}…` : text;
}

function isBlankRow(row: unknown[]): boolean {
  return row.slice(0, MAX_COLUMNS).every((cell) => cellText(cell) === '');
}

/** Строка выглядит как шапка: в ней ≥3 ячейки совпадают с синонимами схемы. */
function looksLikeHeader(row: unknown[], schema: ReportSchema): boolean {
  const cells = row.slice(0, MAX_COLUMNS).map((cell) => cellText(cell));
  if (cells.filter(Boolean).length < 2) return false;
  let matches = 0;
  for (const cell of cells) {
    if (!cell) continue;
    const normalized = cell
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[«»"'`]/g, '')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .trim();
    for (const role of Object.keys(schema.aliases) as ColumnRole[]) {
      const aliases = schema.aliases[role] ?? [];
      if (aliases.some((alias) => alias.toLowerCase().replace(/ё/g, 'е') === normalized)) {
        matches += 1;
        break;
      }
    }
    if (matches >= 3) return true;
  }
  return false;
}

/** Определяет тип строки по набору сопоставленных ролей с заполненными ячейками. */
function classifyRow(
  row: unknown[],
  indices: Partial<Record<ColumnRole, number>>,
): 'asset' | 'cashflow' | 'unknown' {
  const has = (role: ColumnRole) => {
    const index = indices[role];
    return index !== undefined && cellText(row[index]) !== '';
  };

  const identity = has('ticker') || has('isin') || has('name');
  if (identity && (has('quantity') || has('value') || has('price'))) return 'asset';
  if (has('date') && (has('amount') || has('value')) && (has('operationType') || has('type'))) {
    return 'cashflow';
  }
  if (has('date') && has('amount')) return 'cashflow';
  return 'unknown';
}

export function extractRecords(input: ExtractInput): ParseResult {
  const { table, schema, userMapping } = input;
  const header = detectHeader(table.rows, schema);
  const columns = header.columns;
  const resolved = resolveMapping(columns, schema, userMapping ?? header.detectedMapping);
  const indices = resolved.indices;
  const mapping = resolved.mapping;

  const assets: BrokerAssetLike[] = [];
  const cashflows: BrokerCashflowLike[] = [];
  const errors: RowError[] = [];
  let totalRows = 0;
  let skippedRows = 0;

  const reportError = (rowNumber: number, column: string | undefined, message: string) => {
    if (errors.length >= MAX_ROW_ERRORS) return;
    errors.push({ row: rowNumber, ...(column ? { column } : {}), message });
  };

  const read = (row: unknown[], role: ColumnRole): string => {
    const index = indices[role];
    if (index === undefined) return '';
    return cellText(row[index]);
  };

  const startIndex = header.headerRowIndex >= 0 ? header.headerRowIndex + 1 : 0;
  const baseRowNumber = table.firstRowNumber + startIndex;

  for (let offset = 0; offset < table.rows.length - startIndex; offset += 1) {
    const row = table.rows[startIndex + offset] ?? [];
    const rowNumber = baseRowNumber + offset;
    if (isBlankRow(row)) {
      skippedRows += 1;
      continue;
    }
    if (looksLikeHeader(row, schema)) {
      skippedRows += 1;
      continue;
    }

    totalRows += 1;
    const kind = classifyRow(row, indices);
    if (kind === 'unknown') {
      reportError(
        rowNumber,
        undefined,
        'Не удалось определить тип строки: нет ни инструмента с количеством, ни даты с суммой',
      );
      continue;
    }

    if (kind === 'asset') {
      const asset = buildAsset(row, rowNumber, read, reportError);
      if (asset) assets.push(asset);
      continue;
    }

    const cashflow = buildCashflow(row, rowNumber, read, reportError, schema);
    if (cashflow) cashflows.push(cashflow);
  }

  return {
    broker: schema.broker,
    format: 'csv', // переопределяет вызывающий парсер
    columns,
    detectedMapping: header.detectedMapping,
    mapping,
    assets,
    cashflows,
    errors,
    errorsTruncated: errors.length >= MAX_ROW_ERRORS,
    stats: {
      totalRows,
      assetRows: assets.length,
      cashflowRows: cashflows.length,
      skippedRows,
    },
  };
}

function buildAsset(
  row: unknown[],
  rowNumber: number,
  read: (row: unknown[], role: ColumnRole) => string,
  reportError: (row: number, column: string | undefined, message: string) => void,
): BrokerAssetLike | null {
  const tickerRaw = read(row, 'ticker');
  const isin = read(row, 'isin');
  const nameRaw = read(row, 'name');
  const name = nameRaw || tickerRaw || isin;
  const ticker = toTicker(tickerRaw) ?? (tickerRaw ? tickerRaw.toUpperCase().slice(0, 40) : undefined);

  if (!name) {
    reportError(rowNumber, 'name', 'У строки нет ни названия, ни тикера, ни ISIN');
    return null;
  }

  const quantity = toDecimalString(read(row, 'quantity') || read(row, 'value'));
  if (quantity === null) {
    reportError(
      rowNumber,
      'quantity',
      `Не разобрано количество: «${short(read(row, 'quantity') || read(row, 'value'))}»`,
    );
    return null;
  }
  if (Number(quantity) === 0) return null;

  const currency = toCurrency(read(row, 'currency'), 'RUB');
  const price = toDecimalString(read(row, 'price'));
  const valueCell = read(row, 'value');
  const value = toDecimalString(valueCell);

  // Если в колонке «стоимость» на самом деле цена инструмента (у части отчётов
  // Сбера так), а количество задано — считаем стоимость сами.
  const quantityNumber = Number(quantity);
  let lastValue: string | undefined;
  let lastPrice: string | undefined;

  if (price !== null) {
    lastPrice = price;
    lastValue = (Number(price) * quantityNumber).toFixed(2);
  } else if (value !== null) {
    const looksLikeUnitPrice = quantityNumber > 1 && value === quantity && Math.abs(Number(value)) < 1000;
    if (looksLikeUnitPrice) {
      lastPrice = value;
      lastValue = (Number(value) * quantityNumber).toFixed(2);
    } else {
      lastValue = value;
    }
  }

  return {
    externalId: `${ticker ?? isin ?? name}`.toLowerCase(),
    ...(ticker ? { ticker } : {}),
    ...(isin ? { isin } : {}),
    type: toAssetType(read(row, 'type') || nameRaw, name),
    name,
    currency,
    quantity,
    unit: 'pcs',
    ...(lastPrice ? { lastPrice } : {}),
    ...(lastValue ? { lastValue } : {}),
    metadata: { source: 'report', rawName: nameRaw || undefined },
  };
}

function buildCashflow(
  row: unknown[],
  rowNumber: number,
  read: (row: unknown[], role: ColumnRole) => string,
  reportError: (row: number, column: string | undefined, message: string) => void,
  schema: ReportSchema,
): BrokerCashflowLike | null {
  const amountRaw = read(row, 'amount') || read(row, 'value');
  const amount = toDecimalString(amountRaw);
  if (amount === null) {
    reportError(rowNumber, 'amount', `Не разобрана сумма: «${short(amountRaw)}»`);
    return null;
  }

  const dateRaw = read(row, 'date');
  const date = toIsoDate(dateRaw);
  if (!date) {
    reportError(rowNumber, 'date', `Не разобрана дата: «${short(dateRaw)}»`);
    return null;
  }

  const operationRaw = read(row, 'operationType') || read(row, 'type');
  const type = toCashflowType(operationRaw);
  // Сделки купли-продажи — не денежный поток: движение средств уже отражено
  // в стоимости актива. Такие строки отчёта просто пропускаем.
  if (type === 'other' && /покуп|продаж|buy|sell/i.test(operationRaw)) return null;

  const commission = toDecimalString(read(row, 'commission'));
  const note = read(row, 'note') || operationRaw || undefined;

  return {
    externalId: `${date}:${type}:${amount}:${normalizeId(note)}`,
    type: schema.cashflowTypeHint?.[operationRaw] ?? type,
    amount,
    currency: toCurrency(read(row, 'currency'), 'RUB'),
    dateExpected: date,
    dateActual: date,
    status: 'received',
    ...(note ? { note } : {}),
    metadata: {
      source: 'report',
      operationType: operationRaw || undefined,
      ...(commission !== null ? { commission } : {}),
    },
  };
}

function normalizeId(value: string | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-').slice(0, 40);
}

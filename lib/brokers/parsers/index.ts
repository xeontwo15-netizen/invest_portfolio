import { BrokerError } from '@/lib/brokers/errors';
import { brokerMeta } from '@/lib/brokers/registry';
import type { BrokerKind } from '@/lib/brokers/types';
import { ALFA_SCHEMA, REPORT_SCHEMAS, SBER_SCHEMA, VTB_SCHEMA } from './configs';
import { csvToTable, decodeText, parseCsvReport } from './csv-parser';
import { parseExcelReport } from './excel-parser';
import { excelFirstSheetTable } from './excel-preview';
import { extractRecords } from './extract';
import { htmlToTables, looksLikeHtml } from './html-parser';
import { detectHeader, scoreSchema } from './mapping';
import { MAX_REPORT_BYTES, type ParseReportInput, type ParseResult, type ReportSchema, type RowError } from './types';

/**
 * Единая точка входа импорта отчётов.
 *
 * Порядок работы:
 *   1. проверка размера (10 МБ — требование ТЗ, до разбора в память);
 *   2. определение формата (HTML / Excel / CSV) по сигнатуре, а не только по
 *      расширению: брокеры любят отдавать «csv», который на самом деле xlsx;
 *   3. выбор схемы: явный брокер из подключения или автоопределение по
 *      заголовкам (счёт совпадений синонимов);
 *   4. разбор и нормализация в BrokerAssetLike / BrokerCashflowLike.
 */

export { REPORT_SCHEMAS, SBER_SCHEMA, VTB_SCHEMA, ALFA_SCHEMA };
export { listSheets } from './excel-parser';

type Format = 'csv' | 'excel' | 'html';

const MIN_SCHEMA_SCORE = 0.34;

function assertSize(buffer: Buffer): void {
  if (buffer.byteLength > MAX_REPORT_BYTES) {
    throw new BrokerError('parse', `Файл больше 10 МБ (${(buffer.byteLength / 1024 / 1024).toFixed(1)} МБ)`, {
      retryable: false,
      status: 413,
    });
  }
}

export function detectFormat(input: ParseReportInput): Format {
  const name = input.filename.toLowerCase();
  const mime = (input.mimeType ?? '').toLowerCase();

  if (looksLikeHtml(input.buffer)) return 'html';

  const isZip = input.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const isOle = input.buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
  if (isZip || isOle) return 'excel';

  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) return 'excel';
  if (mime.includes('spreadsheet') || mime.includes('ms-excel')) return 'excel';
  if (name.endsWith('.html') || name.endsWith('.htm') || mime.includes('html')) return 'html';
  return 'csv';
}

/** Схема брокера, если он известен (и это брокер с парсером, а не с API). */
export function schemaForBroker(broker: BrokerKind): ReportSchema {
  const schema = REPORT_SCHEMAS.find((candidate) => candidate.broker === broker);
  if (!schema) {
    const meta = brokerMeta(broker);
    throw new BrokerError(
      'unsupported',
      meta.integration === 'api'
        ? `«${meta.label}» работает через API — импорт отчёта для него не нужен`
        : `Для брокера «${meta.label}» нет схемы импорта`,
      { retryable: false },
    );
  }
  return schema;
}

type Preview = { rows: unknown[][]; firstRowNumber: number };

/** Готовит «превью-таблицу» для автоопределения брокера по заголовкам. */
function previewTable(input: ParseReportInput, format: Format): Preview {
  if (format === 'excel') {
    return excelFirstSheetTable(input.buffer);
  }

  if (format === 'html') {
    const tables = htmlToTables(input.buffer.toString('utf8'));
    const widest = tables.reduce<Preview | null>((best, table) => {
      if (!best) return table;
      return table.rows.length > best.rows.length ? table : best;
    }, null);
    if (!widest) throw new BrokerError('parse', 'В HTML-файле не найдено таблиц с данными', { retryable: false });
    return widest;
  }

  const { text } = decodeText(input.buffer);
  const table = csvToTable(text);
  return { rows: table.rows, firstRowNumber: table.firstRowNumber };
}

/**
 * Автоопределение брокера: берём схему с максимальным счётом совпадений.
 * Если ни одна не набрала минимум — не угадываем, а просим брокера/маппинг.
 */
export function detectSchema(input: ParseReportInput, format: Format = detectFormat(input)): ReportSchema {
  const table = previewTable(input, format);
  const scored = REPORT_SCHEMAS.map((schema) => ({ schema, score: scoreSchema(table.rows, schema) })).sort(
    (left, right) => right.score - left.score,
  );

  const best = scored[0];
  if (!best || best.score < MIN_SCHEMA_SCORE) {
    const detected = REPORT_SCHEMAS.map((schema) => ({
      broker: schema.broker,
      headerFound: detectHeader(table.rows, schema).headerRowIndex >= 0,
    }));
    throw new BrokerError(
      'parse',
      'Не удалось определить брокера по заголовкам отчёта. Укажите брокера или поправьте маппинг колонок.',
      { retryable: false, details: detected },
    );
  }

  return best.schema;
}

export function parseReport(input: ParseReportInput): ParseResult {
  assertSize(input.buffer);

  const format = detectFormat(input);
  if (format === 'html') return parseHtmlReport(input);

  const schema = input.broker ? schemaForBroker(input.broker) : detectSchema(input, format);
  const parsed = format === 'excel' ? parseExcelReport(input, schema) : parseCsvReport(input, schema);

  return finalize(parsed);
}

function parseHtmlReport(input: ParseReportInput): ParseResult {
  const html = decodeText(input.buffer).text;
  const tables = htmlToTables(html);
  if (tables.length === 0) {
    throw new BrokerError('parse', 'В HTML-файле не найдено таблиц с данными', { retryable: false });
  }

  const schema = input.broker ? schemaForBroker(input.broker) : pickSchemaByTables(tables);

  const assets: ParseResult['assets'] = [];
  const cashflows: ParseResult['cashflows'] = [];
  const errors: RowError[] = [];
  let columns: string[] = [];
  let mapping: ParseResult['mapping'] = {};
  let detectedMapping: ParseResult['detectedMapping'] = {};
  const stats = { totalRows: 0, assetRows: 0, cashflowRows: 0, skippedRows: 0 };

  for (const table of tables) {
    const score = scoreSchema(table.rows, schema);
    // Мелкие служебные таблицы (реквизиты, итоги) не разбираем: там нет данных.
    if (score < MIN_SCHEMA_SCORE) continue;

    const result = extractRecords({ table, schema, ...(input.mapping ? { userMapping: input.mapping } : {}) });
    assets.push(...result.assets);
    cashflows.push(...result.cashflows);
    errors.push(...result.errors);

    if (!columns.length) columns = result.columns;
    if (!Object.keys(mapping).length) mapping = result.mapping;
    if (!Object.keys(detectedMapping).length) detectedMapping = result.detectedMapping;

    stats.totalRows += result.stats.totalRows;
    stats.assetRows += result.stats.assetRows;
    stats.cashflowRows += result.stats.cashflowRows;
    stats.skippedRows += result.stats.skippedRows;
  }

  return finalize({
    broker: schema.broker,
    format: 'html',
    columns,
    detectedMapping,
    mapping,
    assets,
    cashflows,
    errors: errors.slice(0, 50),
    errorsTruncated: errors.length > 50,
    stats,
  });
}

function pickSchemaByTables(tables: Preview[]): ReportSchema {
  let best: { schema: ReportSchema; score: number } | null = null;
  for (const schema of REPORT_SCHEMAS) {
    const score = tables.reduce((max, table) => Math.max(max, scoreSchema(table.rows, schema)), 0);
    if (!best || score > best.score) best = { schema, score };
  }
  if (!best || best.score < MIN_SCHEMA_SCORE) {
    throw new BrokerError('parse', 'Не удалось определить брокера по HTML-отчёту. Укажите брокера.', {
      retryable: false,
    });
  }
  return best.schema;
}

/** Общие проверки после разбора: пустой результат — это ошибка, а не успех. */
function finalize(result: ParseResult): ParseResult {
  if (result.assets.length === 0 && result.cashflows.length === 0) {
    const firstError = result.errors[0];
    throw new BrokerError(
      'parse',
      firstError
        ? `В отчёте не найдено ни активов, ни операций. Первая ошибка — строка ${firstError.row}: ${firstError.message}`
        : 'В отчёте не найдено ни активов, ни операций. Проверьте, что выбран верный брокер и файл содержит таблицу позиций или операций.',
      { retryable: false, details: { columns: result.columns, mapping: result.mapping } },
    );
  }
  return result;
}

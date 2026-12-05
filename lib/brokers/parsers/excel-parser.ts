import * as XLSX from 'xlsx';
import { BrokerError } from '@/lib/brokers/errors';
import { extractRecords } from './extract';
import { MAX_COLUMNS, type ParseReportInput, type ParseResult, type ReportSchema } from './types';

/**
 * Excel-парсер на SheetJS (xlsx).
 *
 * Особенности реальных отчётов:
 *   - данные лежат не на первом листе (у Сбера первый лист часто «Титул»);
 *   - шапка начинается с 8–12-й строки, выше — реквизиты отчёта;
 *   - даты приходят как Excel-serial (число дней с 1899-12-30), а не строка.
 *     SheetJS с `cellDates: true` конвертирует их в Date — дальше работает
 *     общий toIsoDate.
 *
 * Парсер не бросает исключение на «странных» листах: пустой лист — повод
 * выбрать следующий, а не упасть. Исключение — только когда данных нет вовсе.
 */

function readWorkbook(buffer: Buffer): XLSX.WorkBook {
  try {
    return XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellText: false });
  } catch (error) {
    throw new BrokerError('parse', 'Не удалось прочитать Excel-файл: файл повреждён или это не xlsx/xls', {
      retryable: false,
      cause: error,
    });
  }
}

function sheetHasData(sheet: XLSX.WorkSheet): boolean {
  const ref = sheet['!ref'];
  if (!ref) return false;
  const range = XLSX.utils.decode_range(ref);
  return range.e.r >= 0 && range.e.c >= 0;
}

function pickSheet(workbook: XLSX.WorkBook, schema: ReportSchema): { name: string; sheet: XLSX.WorkSheet } {
  if (schema.sheet && workbook.Sheets[schema.sheet]) {
    return { name: schema.sheet, sheet: workbook.Sheets[schema.sheet]! };
  }

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (sheet && sheetHasData(sheet)) return { name, sheet };
  }

  throw new BrokerError('parse', 'В файле нет ни одного листа с данными', { retryable: false });
}

/** Преобразует лист в таблицу строк с сохранением «адреса» первой строки. */
function sheetToTable(sheet: XLSX.WorkSheet): { rows: unknown[][]; firstRowNumber: number } {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  const ref = sheet['!ref'];
  const firstRowNumber = ref ? XLSX.utils.decode_range(ref).s.r + 1 : 1;

  // SheetJS режет пустые хвостовые колонки сам; ограничиваем ширину, чтобы
  // «мусорные» отчёты не превращались в сотни колонок.
  const trimmed = rows.map((row) => (Array.isArray(row) ? row.slice(0, MAX_COLUMNS) : [row]));
  return { rows: trimmed, firstRowNumber };
}

export function parseExcelReport(input: ParseReportInput, schema: ReportSchema): ParseResult {
  if (input.buffer.byteLength === 0) {
    throw new BrokerError('parse', 'Файл пустой', { retryable: false });
  }

  const workbook = readWorkbook(input.buffer);
  const { name, sheet } = pickSheet(workbook, schema);
  const table = sheetToTable(sheet);

  if (table.rows.every((row) => row.every((cell) => cell === null || String(cell).trim() === ''))) {
    throw new BrokerError('parse', `Лист «${name}» пустой`, { retryable: false });
  }

  const result = extractRecords({
    table,
    schema,
    ...(input.mapping ? { userMapping: input.mapping } : {}),
  });

  return {
    ...result,
    format: 'excel',
    assets: result.assets.map((asset) => ({
      ...asset,
      metadata: { ...asset.metadata, sheet: name },
    })),
  };
}

/** Список листов — для предпросмотра, чтобы пользователь мог выбрать нужный. */
export function listSheets(buffer: Buffer): string[] {
  const workbook = readWorkbook(buffer);
  return workbook.SheetNames;
}

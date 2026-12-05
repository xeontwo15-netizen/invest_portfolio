import Papa from 'papaparse';
import { BrokerError } from '@/lib/brokers/errors';
import { extractRecords } from './extract';
import { HEADER_SCAN_ROWS, MAX_COLUMNS, type ParseReportInput, type ParseResult, type ReportSchema, type RowError } from './types';

/**
 * CSV-парсер на papaparse.
 *
 * Почему не `split(';')`: в отчётах ВТБ и Альфы встречаются кавычки, переводы
 * строк внутри ячеек и «;» внутри названий бумаг («ОФЗ 26238 ; погашение»).
 * papaparse корректно обрабатывает и это, и BOM.
 *
 * Кодировка: определяем без внешних библиотек. Сначала пробуем строгий UTF-8 —
 * если байты невалидны, значит это windows-1251 (типично для выгрузок ВТБ).
 * TextDecoder('windows-1251') встроен в Node и браузеры, поэтому зависимость
 * не нужна.
 */

const DELIMITERS = [';', ',', '\t', '|'] as const;

export function decodeText(buffer: Buffer, preferred?: 'utf-8' | 'windows-1251'): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);

  if (preferred === 'windows-1251') {
    return { text: new TextDecoder('windows-1251').decode(bytes), encoding: 'windows-1251' };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: stripBom(text), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1251').decode(bytes), encoding: 'windows-1251' };
  }
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Автоопределение разделителя: считаем количество разделителей в первых
 * строках и берём тот, у которого разброс по строкам минимален (то есть он
 * действительно разделяет колонки, а не встречается в тексте).
 */
export function detectDelimiter(text: string, sampleRows = 20): string {
  const lines = text.split(/\r?\n/).slice(0, sampleRows).filter((line) => line.trim() !== '');
  if (lines.length === 0) return ';';

  let best = { delimiter: ';', score: -1 };
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => line.split(delimiter).length);
    if (counts.every((count) => count <= 1)) continue;
    const average = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    const variance = counts.reduce((sum, count) => sum + (count - average) ** 2, 0) / counts.length;
    // Чем больше средняя «ширина» и чем стабильнее — тем лучше.
    const score = average - variance;
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

/** Разбирает CSV в таблицу строк (без типизации: числа разбираем сами). */
export function csvToTable(text: string, delimiter?: string): { rows: unknown[][]; firstRowNumber: number; parseErrors: RowError[] } {
  const parsed = Papa.parse<string[]>(text, {
    delimiter: delimiter ?? detectDelimiter(text),
    newline: '\n',
    header: false,
    skipEmptyLines: false,
    quoteChar: '"',
    escapeChar: '"',
  });

  const rows = (parsed.data as unknown[][]).map((row) => (Array.isArray(row) ? row.slice(0, MAX_COLUMNS) : [row]));

  // Строки-ошибки papaparse: обычно «TooFewFields»/«TooManyFields» — это не
  // повод падать, показываем как построчное замечание.
  const parseErrors: RowError[] = [];
  for (const error of parsed.errors.slice(0, MAX_COLUMNS)) {
    if (error.row === undefined) continue;
    parseErrors.push({
      row: error.row + 1,
      message: `Строка разобрана с замечанием: ${error.message}`,
    });
  }

  return { rows, firstRowNumber: 1, parseErrors };
}

export function parseCsvReport(input: ParseReportInput, schema: ReportSchema): ParseResult {
  if (input.buffer.byteLength === 0) {
    throw new BrokerError('parse', 'Файл пустой', { retryable: false });
  }

  const { text, encoding } = decodeText(input.buffer, schema.encoding);
  if (!text.trim()) {
    throw new BrokerError('parse', 'Файл пустой', { retryable: false });
  }

  const { rows, firstRowNumber, parseErrors } = csvToTable(text, schema.delimiter);

  const result = extractRecords({
    table: { rows, firstRowNumber },
    schema,
    ...(input.mapping ? { userMapping: input.mapping } : {}),
  });

  const strippedRows = rows.slice(0, HEADER_SCAN_ROWS).filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  if (strippedRows.length === 0) {
    throw new BrokerError('parse', 'В файле нет данных: только пустые строки', { retryable: false });
  }

  // Ошибки формата (кавычки/колонки) добавляем в тот же список, что и ошибки строк.
  const errors = [...result.errors, ...parseErrors].sort((left, right) => left.row - right.row).slice(0, 50);

  return {
    ...result,
    format: 'csv',
    errors,
    assets: result.assets.map((asset) => ({
      ...asset,
      metadata: { ...asset.metadata, encoding },
    })),
  };
}

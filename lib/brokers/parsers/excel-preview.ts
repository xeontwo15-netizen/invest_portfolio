import * as XLSX from 'xlsx';

/**
 * Быстрое чтение первого листа с данными — только чтобы понять, «наш» ли это
 * отчёт (автоопределение брокера по заголовкам). Полный разбор делает
 * excel-parser.ts, здесь важен минимум работы и никаких исключений наружу.
 */

export type SheetPreview = { rows: unknown[][]; firstRowNumber: number };

export function excelFirstSheetTable(buffer: Buffer): SheetPreview {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellText: false });

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;

    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true });
    const hasData = rows.some((row) => Array.isArray(row) && row.some((cell) => cell !== null && String(cell).trim() !== ''));
    if (!hasData) continue;

    const ref = sheet['!ref'];
    return { rows, firstRowNumber: ref ? XLSX.utils.decode_range(ref).s.r + 1 : 1 };
  }

  return { rows: [], firstRowNumber: 1 };
}

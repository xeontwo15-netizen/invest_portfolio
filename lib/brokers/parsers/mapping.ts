import { HEADER_SCAN_ROWS, MAX_COLUMNS, type ColumnMapping, type ColumnRole, type ReportSchema } from './types';

/**
 * Сопоставление колонок отчёта с ролями.
 *
 * Отчёты брокеров — это таблицы из личного кабинета, а не API: у каждого
 * брокера свои заголовки, перед таблицей бывает 8–15 строк «шапки» (название
 * отчёта, период, номер счёта), а заголовки иногда дублируются. Поэтому здесь
 * нет фиксированных индексов колонок: мы ищем строку-заголовок по плотности
 * совпадений с синонимами, а затем строим отображение роль → индекс.
 */

/** Приводит заголовок к сравнимому виду: регистр, «ё», кавычки, пунктуация. */
export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'`]/g, '')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

/**
 * Совпадает ли заголовок с одним из синонимов роли: сначала точное равенство,
 * затем вхождение для достаточно длинных синонимов («цена последней сделки» ⊃ «цена»).
 */
export function headerMatchesRole(header: string, role: ColumnRole, schema: ReportSchema): boolean {
  if (!header) return false;
  const aliases = schema.aliases[role] ?? [];
  for (const alias of aliases) {
    const normalized = normalizeHeader(alias);
    if (!normalized) continue;
    if (header === normalized) return true;
  }
  for (const alias of aliases) {
    const normalized = normalizeHeader(alias);
    if (normalized.length >= 4 && header.includes(normalized)) return true;
  }
  return false;
}

export type HeaderDetection = {
  /** Индекс строки-заголовка в таблице или -1. */
  headerRowIndex: number;
  /** Найденные заголовки (в исходном виде, как их видит пользователь). */
  columns: string[];
  /** Роль → индекс колонки. */
  indices: Partial<Record<ColumnRole, number>>;
  /** Роль → исходный заголовок (для ответа и предпросмотра). */
  detectedMapping: ColumnMapping;
  /** Сколько ролей удалось сопоставить. */
  matchedRoles: number;
};

/**
 * Ищет строку-заголовок среди первых HEADER_SCAN_ROWS строк.
 *
 * Правило выбора: максимальное число сопоставленных ролей; при равенстве
 * выигрывает более ранняя строка. Минимум — 2 роли, иначе считаем, что шапки нет.
 */
export function detectHeader(rows: unknown[][], schema: ReportSchema): HeaderDetection {
  const empty: HeaderDetection = {
    headerRowIndex: -1,
    columns: [],
    indices: {},
    detectedMapping: {},
    matchedRoles: 0,
  };

  let best = empty;
  const limit = Math.min(rows.length, HEADER_SCAN_ROWS);

  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const cells = (rows[rowIndex] ?? []).slice(0, MAX_COLUMNS).map((cell) => String(cell ?? '').trim());
    if (cells.filter(Boolean).length < 2) continue;

    const indices: Partial<Record<ColumnRole, number>> = {};
    const detectedMapping: ColumnMapping = {};

    cells.forEach((cell, columnIndex) => {
      const header = normalizeHeader(cell);
      if (!header) return;
      for (const role of Object.keys(schema.aliases) as ColumnRole[]) {
        if (indices[role] !== undefined) continue;
        if (headerMatchesRole(header, role, schema)) {
          indices[role] = columnIndex;
          detectedMapping[role] = cell;
        }
      }
    });

    const matchedRoles = Object.keys(indices).length;
    if (matchedRoles > best.matchedRoles) {
      best = { headerRowIndex: rowIndex, columns: cells, indices, detectedMapping, matchedRoles };
    }
  }

  if (best.matchedRoles < 2) return empty;
  return best;
}

/**
 * Пользовательская правка маппинга: значения — заголовки, которые он выбрал.
 * Заголовок может не найтись (пользователь прислал старый маппинг после
 * переименования колонки) — такую роль молча пропускаем, остальные работают.
 */
export function resolveMapping(
  columns: string[],
  schema: ReportSchema,
  userMapping?: ColumnMapping,
): { mapping: ColumnMapping; indices: Partial<Record<ColumnRole, number>> } {
  const combined: ColumnMapping = { ...schema.defaults, ...userMapping };
  const indices: Partial<Record<ColumnRole, number>> = {};
  const mapping: ColumnMapping = {};

  for (const role of Object.keys(combined) as ColumnRole[]) {
    const label = combined[role];
    if (!label) continue;
    const index = columns.indexOf(label);
    if (index === -1) continue;
    indices[role] = index;
    mapping[role] = label;
  }

  return { mapping, indices };
}

/**
 * Насколько схема похожа на файл: используется для автоопределения брокера,
 * когда пользователь загрузил отчёт без указания брокера.
 */
export function scoreSchema(rows: unknown[][], schema: ReportSchema): number {
  const detection = detectHeader(rows, schema);
  if (detection.matchedRoles === 0) return 0;
  // Нормируем: 6+ совпавших ролей — уверенное определение.
  return Math.min(1, detection.matchedRoles / 6);
}

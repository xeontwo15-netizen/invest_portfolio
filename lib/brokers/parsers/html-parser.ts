/**
 * Минимальный разбор HTML-таблиц из отчётов, сохранённых из личного кабинета.
 *
 * Почему без jsdom/cheerio: отчёт — это статический файл с таблицами, а не
 * живая страница. Полный DOM-парсер тянет десяток мегабайт зависимостей и
 * открывает лишнюю поверхность атаки (jsdom исполняет скрипты). Здесь нужен
 * только текст ячеек — достаточно регулярных выражений по <tr>/<td>.
 *
 * Ограничения (сознательные): вложенные таблицы не поддерживаются, colspan и
 * rowspan не разворачиваются. В отчётах Сбера и Альфы их в таблицах с
 * позициями нет; если появятся — импорт вернёт построчные ошибки, а не мусор.
 */

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&laquo;': '«',
  '&raquo;': '»',
  '&mdash;': '—',
  '&ndash;': '–',
  '&deg;': '°',
  '&euro;': '€',
  '&pound;': '£',
  '&yen;': '¥',
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&[a-z]+;|&#x?[0-9a-f]+;/gi, (match) => {
      const direct = ENTITIES[match.toLowerCase()];
      if (direct !== undefined) return direct;
      if (/^&#x/i.test(match)) {
        const code = Number.parseInt(match.slice(3, -1), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (match.startsWith('&#')) {
        const code = Number.parseInt(match.slice(2, -1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '));
}

export type HtmlTable = {
  rows: unknown[][];
  /** Номер первой строки таблицы в документе (для сообщений об ошибках). */
  firstRowNumber: number;
};

/** Достаёт все таблицы документа: одна таблица = одна позиция/операции. */
export function htmlToTables(html: string): HtmlTable[] {
  const tables: HtmlTable[] = [];
  const tableMatches = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) ?? [];

  for (const tableHtml of tableMatches) {
    const rows: unknown[][] = [];
    let rowNumber = 0;

    const rowMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
    for (const rowHtml of rowMatches) {
      rowNumber += 1;
      const cellMatches = rowHtml.match(/<(t[hd])\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
      if (cellMatches.length === 0) continue;
      const cells = cellMatches.map((cellHtml) =>
        stripTags(cellHtml.replace(/^<t[hd]\b[^>]*>/i, '').replace(/<\/t[hd]>$/i, '')),
      );
      rows.push(cells);
    }

    if (rows.length > 0) tables.push({ rows, firstRowNumber: 1 });
  }

  return tables;
}

export function looksLikeHtml(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 512).toString('utf8').trimStart().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html') || head.includes('<table');
}

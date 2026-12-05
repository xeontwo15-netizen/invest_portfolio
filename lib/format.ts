/**
 * Форматирование для экранов.
 *
 * Одна точка правды для чисел денег/дат: иначе в таблице стоимость, в карточке
 * «Итого» и в графике появляются разные разделители и знаки.
 *
 * Правила:
 *  - деньги — ru-RU, всегда с валютой, копейки только когда есть (так таблица
 *    не расползается: 1 250 ₽ против 1 250,40 ₽);
 *  - проценты со знаком (доходность бывает отрицательной — знак нужен);
 *  - даты — dd.MM.yyyy в интерфейсе, ISO в атрибутах/логике;
 *  - null — не «0», а «—»: пустая цена и нулевая цена — разные вещи.
 */

const moneyFormatters = new Map<string, Intl.NumberFormat>();

function moneyFormatter(currency: string): Intl.NumberFormat {
  const key = currency.toUpperCase();
  let formatter = moneyFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: key,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    moneyFormatters.set(key, formatter);
  }
  return formatter;
}

export type Numeric = number | string | { toString(): string } | null | undefined;

export function toNumber(value: Numeric): number | null {
  if (value === null || value === undefined) return null;
  const raw = typeof value === 'number' ? value : Number(value.toString());
  return Number.isFinite(raw) ? raw : null;
}

/** 1 250 ₽ / 1 250,40 ₽; null → «—». */
export function formatMoney(value: Numeric, currency = 'RUB'): string {
  const n = toNumber(value);
  if (n === null) return '—';
  return moneyFormatter(currency).format(n);
}

/** Компактно для крупных сумм на мобильном: 1,2 млн ₽. */
export function formatMoneyCompact(value: Numeric, currency = 'RUB'): string {
  const n = toNumber(value);
  if (n === null) return '—';
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: currency.toUpperCase(),
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n);
}

/** 12 400 / 12 400,25 (без валюты) — для количеств и цен в таблицах. */
export function formatNumber(value: Numeric, maximumFractionDigits = 2): string {
  const n = toNumber(value);
  if (n === null) return '—';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits }).format(n);
}

/** +12,4 % / −3,1 %; знак важен: цвет и стрелка опираются на него. */
export function formatPercent(value: Numeric, fractionDigits = 1): string {
  const n = toNumber(value);
  if (n === null) return '—';
  const formatted = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(n);
  return n > 0 ? `+${formatted} %` : `${formatted} %`;
}

/** dd.MM.yyyy. Принимает Date, ISO-строку, «2025-01-31». */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

/** 31 января — для календаря и списка выплат. */
export function formatDayMonth(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date);
}

export function formatMonthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

/** «сегодня», «вчера», «3 дня назад» — для метки свежести кеша. */
export function formatRelativeDay(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (diffDays <= 0) return 'сегодня';
  if (diffDays === 1) return 'вчера';
  if (diffDays < 7) return `${diffDays} дн. назад`;
  return formatDate(date);
}

/** Русская плюрализация: plural(3, ['актив','актива','активов']). */
export function plural(count: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

/** «через 12 дн.» / «просрочено на 3 дн.» — для next_payment. */
export function formatDaysLeft(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffDays = Math.ceil((date.getTime() - Date.now()) / 86_400_000);
  if (diffDays === 0) return 'сегодня';
  if (diffDays > 0) return `через ${diffDays} ${plural(diffDays, ['день', 'дня', 'дней'])}`;
  const overdue = Math.abs(diffDays);
  return `просрочено на ${overdue} ${plural(overdue, ['день', 'дня', 'дней'])}`;
}

/** ISO-дата для <time dateTime>: 2025-01-31. */
export function toIsoDay(value: Date | string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString().slice(0, 10);
}

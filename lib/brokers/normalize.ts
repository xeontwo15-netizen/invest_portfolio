import type { AssetType, CashflowType, Currency } from '@prisma/client';

/**
 * Нормализация «грязных» данных брокеров. Всё, что приходит из API и отчётов,
 * проходит через этот файл: суммы с пробелами и запятыми, даты в трёх форматах,
 * тикеры в разном регистре, валюты в виде «₽» и «RUR».
 *
 * Правило: функции здесь НЕ бросают исключений на пустом месте — они либо
 * возвращают значение, либо null; решение «это ошибка строки» принимает парсер,
 * которому нужен номер строки и понятный текст.
 */

const NBSP = /[\u00a0\u202f]/g;

/** «1 234,56 ₽» → "1234.56"; «(1 000)» → "-1000"; «12,5%» → "12.5". */
export function toDecimalString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? trimZeros(value.toFixed(10)) : null;

  let text = String(value).trim();
  if (!text) return null;

  text = text.replace(NBSP, ' ').replace(/\s|\u2009/g, '');
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[₽$€¥£]|руб\.?|р\.?$|RUB|USD|EUR|CNY|%|шт\.?|pcs?/gi, '').trim();

  // Разделители: "1.234,56" (RU) vs "1,234.56" (EN).
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma > lastDot) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    text = text.replace(/,/g, '');
  } else if (lastComma !== -1) {
    text = text.replace(',', '.');
  }

  text = text.replace(/[^0-9.\-+]/g, '');
  if (!/^[-+]?\d*(\.\d+)?$/.test(text) || text === '' || text === '-' || text === '.') return null;

  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  return trimZeros((negative ? -Math.abs(parsed) : parsed).toFixed(10));
}

/** Число из «грязной» строки — только для внутренней арифметики. */
export function toNumber(value: unknown): number | null {
  const normalized = toDecimalString(value);
  return normalized === null ? null : Number(normalized);
}

function trimZeros(fixed: string): string {
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/** Приведение к строке с фиксированным числом знаков (для Decimal-полей). */
export function decimal(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return (0).toFixed(fractionDigits);
  // Обычный toFixed округляет по двоичному представлению: 1.005 в float — это
  // 1.00499999…, и деньги «теряют копейку». Добавляем EPSILON, чтобы получить
  // ожидаемое человеком округление половины вверх.
  const factor = 10 ** fractionDigits;
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.round((Math.abs(value) + Number.EPSILON) * factor) / factor;
  return (sign * rounded).toFixed(fractionDigits);
}

/** Деньги брокера в units+nano (T-Invest MoneyValue, ALOR) → decimal-строка. */
export function unitsNanoToDecimal(units: string | number | undefined, nano: number | undefined): string | null {
  if (units === undefined && nano === undefined) return null;
  const whole = Number(units ?? 0);
  if (!Number.isFinite(whole)) return null;
  const sign = whole < 0 || (nano ?? 0) < 0 ? -1 : 1;
  const value = Math.abs(whole) + Math.abs(nano ?? 0) / 1e9;
  return trimZeros((sign * value).toFixed(9));
}

/** «99,5» → 99.5 уже внутри toDecimalString; здесь — множитель количества. */
export function multiply(a: unknown, b: unknown, fractionDigits = 8): string | null {
  const left = toNumber(a);
  const right = toNumber(b);
  if (left === null || right === null) return null;
  // Хвостовые нули не нужны: Prisma Decimal(28,10) сам дополнит разряды,
  // а «37479.60000000» в интерфейсе и логах только мешает читать.
  return trimZeros((left * right).toFixed(fractionDigits));
}

/**
 * Даты: "12.03.2025", "12/03/2025", "2025-03-12", "12.03.25", Date,
 * unix-ms и Excel serial number (45000). Возвращает "YYYY-MM-DD".
 */
export function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : dateOnly(value.getTime());

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    // Excel serial: 1 = 1900-01-01 (с поправкой на «високосный баг» 1900 года).
    if (value > 20_000 && value < 80_000) return dateOnly(Math.round((value - 25_569) * 86_400_000));
    return dateOnly(value > 1e11 ? value : value * 1000);
  }

  const text = String(value).trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;

  match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(text);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    let year = Number(match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? dateOnly(parsed) : null;
}

function dateOnly(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Тот же разбор, но с сохранением времени (для меток синка). */
export function toIsoDateTime(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value > 1e11 ? value : value * 1000).toISOString();
  }
  const text = String(value ?? '').trim();
  if (!text) return null;
  const dateOnlyValue = toIsoDate(text);
  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  return dateOnlyValue ? `${dateOnlyValue}T00:00:00.000Z` : null;
}

const CURRENCY_ALIASES: Record<string, Currency> = {
  RUB: 'RUB', RUR: 'RUB', РУБ: 'RUB', "₽": 'RUB', '643': 'RUB',
  USD: 'USD', USDT: 'USD', '$': 'USD', '840': 'USD',
  EUR: 'EUR', '€': 'EUR', '978': 'EUR',
  CNY: 'CNY', '¥': 'CNY', '156': 'CNY',
  KZT: 'KZT', '398': 'KZT',
  GBP: 'GBP', '£': 'GBP', '826': 'GBP',
  CHF: 'CHF', '756': 'CHF',
  HKD: 'HKD', '344': 'HKD',
};

export function toCurrency(value: unknown, fallback: Currency = 'RUB'): Currency {
  if (!value) return fallback;
  const key = String(value).trim().toUpperCase().replace(/[.\s]/g, '');
  const direct = CURRENCY_ALIASES[key];
  if (direct) return direct;
  // "руб." / "RUB." / "российский рубль"
  for (const [alias, currency] of Object.entries(CURRENCY_ALIASES)) {
    if (key.startsWith(alias) || key.includes(alias)) return currency;
  }
  return fallback;
}

const ASSET_TYPE_HINTS: Record<string, AssetType> = {
  // RU-термины отчётов и API
  акция: 'stock', акции: 'stock', фонд: 'etf', пиф: 'etf', бпиф: 'etf', etf: 'etf',
  облигация: 'bond', облигации: 'bond', офз: 'bond', бонды: 'bond', bond: 'bond',
  депозит: 'deposit', вклад: 'deposit', deposit: 'deposit',
  фьючерс: 'structured', фьючерсы: 'structured', опцион: 'structured', форвард: 'structured',
  металл: 'metal', золото: 'metal', серебро: 'metal', platinum: 'metal',
  недвижимость: 'realty', недвижки: 'realty',
  криптовалюта: 'crypto', крипта: 'crypto', crypto: 'crypto', токен: 'crypto',
  нпф: 'pension', пенсия: 'pension', пенсионный: 'pension',
  займ: 'loan_given', 'заём': 'loan_given', loan: 'loan_given',
  structured: 'structured', структурный: 'structured',
};

/** Тип бумаги: сначала по явному типу, потом по подсказке из названия. */
export function toAssetType(rawType: unknown, nameHint?: string): AssetType {
  const probe = (raw: unknown): AssetType | null => {
    if (!raw) return null;
    const key = String(raw).trim().toLowerCase();
    const direct = ASSET_TYPE_HINTS[key];
    if (direct) return direct;
    for (const [hint, type] of Object.entries(ASSET_TYPE_HINTS)) {
      if (key.includes(hint)) return type;
    }
    return null;
  };

  return (
    probe(rawType) ??
    probe(nameHint) ??
    // T-Invest instrumentType: INSTRUMENT_TYPE_SHARE / _BOND / _ETF / _CURRENCY…
    probe(String(rawType ?? '').toLowerCase().replace('instrument_type_', '')) ??
    'other'
  );
}

const CASHFLOW_HINTS: Record<string, CashflowType> = {
  div: 'dividend', 'дивиденд': 'dividend', dividend: 'dividend', 'выплата дивидендов': 'dividend',
  coupon: 'coupon', купон: 'coupon', 'купонный доход': 'coupon', оферта: 'coupon',
  amort: 'amortization', амортизация: 'amortization', погашение: 'amortization', redemption: 'amortization',
  rent: 'rent', аренда: 'rent', rental: 'rent',
  interest: 'interest', процент: 'interest', начисление: 'interest',
  fee: 'fee', комиссия: 'fee', commission: 'fee', 'биржа': 'fee', брокер: 'fee', обслуживание: 'fee',
  tax: 'fee', ндфл: 'fee', налог: 'fee',
  withdraw: 'withdrawal', вывод: 'withdrawal', списание: 'withdrawal', output: 'withdrawal',
  topup: 'deposit_topup', пополнение: 'deposit_topup', deposit: 'deposit_topup', input: 'deposit_topup',
};

/** Тип операции → CashflowType. Неизвестное не теряем: уходит в `other`. */
export function toCashflowType(raw: unknown): CashflowType {
  if (!raw) return 'other';
  const key = String(raw).trim().toLowerCase().replace(/[_\s-]+/g, ' ');
  const direct = CASHFLOW_HINTS[key];
  if (direct) return direct;
  for (const [hint, type] of Object.entries(CASHFLOW_HINTS)) {
    if (key.includes(hint)) return type;
  }
  return 'other';
}

/** Тикер: MOEX отдаёт "SBER", отчёты — "SBER (ПАО)". */
export function toTicker(value: unknown): string | null {
  if (!value) return null;
  const match = /[A-ZА-Я0-9]{2,12}/.exec(String(value).toUpperCase());
  return match ? match[0] : null;
}

export function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
}

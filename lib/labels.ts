/**
 * Человеческие подписи для enum'ов схемы.
 *
 * Одна точка правды: тип актива встречается в таблице портфеля, в карточке,
 * в календаре и в фильтрах импорта. Если подписи разъедутся, пользователь
 * увидит «bond» в одном месте и «Облигация» в другом.
 */

export const ASSET_TYPE_LABEL: Record<string, string> = {
  stock: 'Акция',
  bond: 'Облигация',
  etf: 'Фонд (ETF)',
  crypto: 'Криптовалюта',
  deposit: 'Вклад',
  realty: 'Недвижимость',
  metal: 'Драгоценный металл',
  loan_given: 'Выданный заём',
  pension: 'Пенсионный счёт',
  structured: 'Структурный продукт',
  other: 'Другое',
};

export const ASSET_STATUS_LABEL: Record<string, string> = {
  open: 'Открыт',
  closed: 'Закрыт',
  frozen: 'Заморожен',
};

export const CASHFLOW_TYPE_LABEL: Record<string, string> = {
  dividend: 'Дивиденд',
  coupon: 'Купон',
  amortization: 'Амортизация',
  rent: 'Аренда',
  interest: 'Проценты',
  fee: 'Комиссия',
  tax: 'Налог',
  deposit: 'Пополнение',
  withdrawal: 'Вывод',
  other: 'Другое',
};

/** Какие денежные потоки считаем доходом, а какие — движением денег. */
export const INCOME_CASHFLOW_TYPES = ['dividend', 'coupon', 'rent', 'interest'] as const;

export const CASHFLOW_STATUS_LABEL: Record<string, string> = {
  planned: 'Планируется',
  expected: 'Ожидается',
  received: 'Получено',
  partially_received: 'Частично',
  cancelled: 'Отменено',
};

export const RECURRENCE_LABEL: Record<string, string> = {
  none: 'Разово',
  monthly: 'Ежемесячно',
  quarterly: 'Ежеквартально',
  semiannual: 'Раз в полгода',
  annual: 'Ежегодно',
};

export const BROKER_STATUS_LABEL: Record<string, string> = {
  active: 'Подключён',
  expired: 'Токен истёк',
  revoked: 'Доступ отозван',
  error: 'Ошибка',
};

export const UNIT_LABEL: Record<string, string> = {
  pcs: 'шт.',
  g: 'г',
  sqm: 'м²',
  contract: 'контр.',
};

export function labelOf(map: Record<string, string>, key: string | null | undefined, fallback = '—'): string {
  if (!key) return fallback;
  return map[key] ?? key;
}

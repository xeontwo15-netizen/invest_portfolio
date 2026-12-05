import { describe, expect, it } from 'vitest';

import {
  asString,
  decimal,
  multiply,
  toAssetType,
  toCashflowType,
  toCurrency,
  toDecimalString,
  toIsoDate,
  toTicker,
  unitsNanoToDecimal,
} from '@/lib/brokers/normalize';

/**
 * Нормализация данных брокеров.
 *
 * Это самый «грязный» слой: у каждого брокера свои форматы сумм, дат и типов
 * инструментов. Ошибка здесь тихо портит деньги в портфеле, поэтому тесты
 * покрывают реальные странности: NBSP, «1.234,56», скобки как минус, даты
 * dd.MM.yyyy, Excel-сериалы, gRPC units/nano.
 */
describe('normalize: числа и деньги', () => {
  it('разбирает русский и международный форматы', () => {
    // На выходе — канонический вид для Prisma Decimal: точка как разделитель,
    // без пробелов между разрядами.
    expect(toDecimalString('1 234,56')).toBe('1234.56');
    expect(toDecimalString('1.234,56')).toBe('1234.56'); // точка — разряды, запятая — дробь
    expect(toDecimalString('1,234.56')).toBe('1234.56');
    expect(toDecimalString('1\u00a0234,56 ₽')).toBe('1234.56');
    expect(toDecimalString('12 500 руб.')).toBe('12500');
  });

  it('скобки означают минус, плюс отбрасывается', () => {
    expect(toDecimalString('(1 200)')).toBe('-1200');
    expect(toDecimalString('+500')).toBe('500');
  });

  it('пустые и нечисловые значения дают null', () => {
    expect(toDecimalString('')).toBeNull();
    expect(toDecimalString('—')).toBeNull();
    expect(toDecimalString(undefined)).toBeNull();
    expect(toDecimalString('нет данных')).toBeNull();
  });

  it('decimal форматирует с фиксированной точностью', () => {
    expect(decimal(1.005, 2)).toBe('1.01');
    expect(decimal(1000, 0)).toBe('1000');
  });

  it('units/nano из gRPC складываются в десятичную строку', () => {
    expect(unitsNanoToDecimal('15', 500_000_000)).toBe('15.5');
    expect(unitsNanoToDecimal('-3', 250_000_000)).toBe('-3.25');
    expect(unitsNanoToDecimal(undefined, undefined)).toBeNull();
  });

  it('multiply считает стоимость позиции', () => {
    expect(multiply('120', '312,33')).toBe('37479.6');
    expect(multiply('12.5', '2')).toBe('25');
    expect(multiply('abc', '2')).toBeNull();
  });
});

describe('normalize: даты', () => {
  it('dd.MM.yyyy и dd/MM/yy', () => {
    expect(toIsoDate('05.12.2026')).toBe('2026-12-05');
    expect(toIsoDate('5/12/26')).toBe('2026-12-05');
  });

  it('ISO и Date проходят как есть', () => {
    expect(toIsoDate('2026-12-05')).toBe('2026-12-05');
    expect(toIsoDate(new Date('2026-12-05T10:00:00Z'))).toBe('2026-12-05');
  });

  it('Excel-сериал (число дней от 1899-12-30)', () => {
    // 46361 = 2026-12-05 (эпоха Excel — 1899-12-30)\n    expect(toIsoDate(46361)).toBe('2026-12-05');
  });

  it('мусор даёт null, а не Invalid Date', () => {
    expect(toIsoDate('')).toBeNull();
    expect(toIsoDate('не дата')).toBeNull();
    expect(toIsoDate('32.13.2026')).toBeNull();
  });
});

describe('normalize: классификаторы', () => {
  it('валюты по кодам и символам', () => {
    expect(toCurrency('RUB')).toBe('RUB');
    expect(toCurrency('₽')).toBe('RUB');
    expect(toCurrency('rur')).toBe('RUB');
    expect(toCurrency('643')).toBe('RUB');
    expect(toCurrency('USD')).toBe('USD');
    expect(toCurrency('что-то')).toBe('RUB'); // fallback
  });

  it('тип актива по русским названиям', () => {
    expect(toAssetType('Акция')).toBe('stock');
    expect(toAssetType('Облигация')).toBe('bond');
    expect(toAssetType('ОФЗ')).toBe('bond');
    expect(toAssetType('Вклад')).toBe('deposit');
    expect(toAssetType('Драгоценный металл')).toBe('metal');
    expect(toAssetType('')).toBe('other');
  });

  it('тип актива уточняется по имени, если тип не распознан', () => {
    expect(toAssetType('неизвестно', 'ОФЗ 26238')).toBe('bond');
  });

  it('типы денежных потоков', () => {
    expect(toCashflowType('ДИВИДЕНД')).toBe('dividend');
    expect(toCashflowType('Купон')).toBe('coupon');
    expect(toCashflowType('Налог')).toBe('fee');
    expect(toCashflowType('Пополнение')).toBe('deposit_topup');
    expect(toCashflowType('??')).toBe('other');
  });

  it('тикер и строки чистятся от мусора', () => {
    expect(toTicker(' sber ')).toBe('SBER');
    expect(toTicker('')).toBeNull();
    expect(asString('  значение  ')).toBe('значение');
    expect(asString(42)).toBe('42');
    expect(asString(null)).toBeNull();
  });
});

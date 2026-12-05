import { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';

/**
 * Портфельная аналитика считается НА ЛЕТУ.
 * В БД нет ни текущей цены актива, ни доходности — только:
 *   - Asset (позиция),
 *   - Valuation (история цен, последняя запись = текущая цена),
 *   - Cashflow (дивиденды/купоны/аренда).
 *
 * Отсюда два следствия, которые надо держать в голове:
 *  1) Любая агрегация — это запрос + вычисление, кэшировать нужно осознанно
 *     (например, unstable_cache на 60 c), а не хранить в колонке.
 *  2) "Себестоимость" пока берётся как ПЕРВАЯ Valuation позиции либо
 *     metadata.costBasis, если брокер его отдал. Когда появится сущность
 *     Transaction (покупки/продажи), cost basis переедет туда — см. TODO.
 */

const zero = new Prisma.Decimal(0);

export type LatestValuation = {
  date: Date;
  price: Prisma.Decimal | null;
  value: Prisma.Decimal;
  currency: string;
};

export type AssetMetrics = {
  assetId: string;
  currency: string;
  quantity: Prisma.Decimal;
  latestValuation: LatestValuation | null;
  /** Стоимость позиции сегодня: последняя Valuation либо null, если цен ещё нет. */
  currentValue: Prisma.Decimal | null;
  /** Принятая себестоимость (первая оценка / metadata.costBasis). */
  costBasis: Prisma.Decimal | null;
  /** Полученный доход: дивиденды, купоны, аренда, проценты. */
  incomeReceived: Prisma.Decimal;
  /** Запланированный (ещё не полученный) доход. */
  incomePlanned: Prisma.Decimal;
  /** Нереализованный результат = currentValue − costBasis. */
  unrealizedPnl: Prisma.Decimal | null;
  /** Доходность, % : (currentValue + income − costBasis) / costBasis × 100. */
  totalReturnPct: number | null;
};

function toDecimal(value: Prisma.Decimal | number | string | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return zero;
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

function costBasisFromMetadata(metadata: Prisma.JsonValue): Prisma.Decimal | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const raw = (metadata as Record<string, unknown>).costBasis;
  if (typeof raw === 'number' || typeof raw === 'string') {
    const d = toDecimal(raw);
    return d.greaterThan(0) ? d : null;
  }
  return null;
}

async function latestValuationsByAsset(assetIds: string[]): Promise<Map<string, LatestValuation>> {
  if (assetIds.length === 0) return new Map();

  // distinct по assetId выполняется клиентом Prisma; для портфеля в сотни
  // активов это дешевле, чем отдельный запрос на каждый актив.
  const rows = await prisma.valuation.findMany({
    where: { assetId: { in: assetIds } },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    distinct: ['assetId'],
    select: { assetId: true, date: true, price: true, value: true, currency: true },
  });

  const map = new Map<string, LatestValuation>();
  for (const row of rows) {
    map.set(row.assetId, { date: row.date, price: row.price, value: row.value, currency: row.currency });
  }
  return map;
}

async function firstValuationsByAsset(assetIds: string[]): Promise<Map<string, Prisma.Decimal>> {
  if (assetIds.length === 0) return new Map();
  const rows = await prisma.valuation.findMany({
    where: { assetId: { in: assetIds } },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    distinct: ['assetId'],
    select: { assetId: true, value: true },
  });
  return new Map(rows.map((r) => [r.assetId, r.value]));
}

const INCOME_TYPES = ['dividend', 'coupon', 'rent', 'interest'] as const;
const RECEIVED_STATUSES = ['received', 'partially_received'] as const;
const PLANNED_STATUSES = ['planned', 'expected'] as const;

async function incomeByAsset(assetIds: string[]): Promise<Map<string, { received: Prisma.Decimal; planned: Prisma.Decimal }>> {
  if (assetIds.length === 0) return new Map();

  const groups = await prisma.cashflow.groupBy({
    by: ['assetId', 'status'],
    where: {
      assetId: { in: assetIds },
      type: { in: [...INCOME_TYPES] },
      status: { in: [...RECEIVED_STATUSES, ...PLANNED_STATUSES] },
    },
    _sum: { amount: true },
  });

  const map = new Map<string, { received: Prisma.Decimal; planned: Prisma.Decimal }>();
  for (const g of groups) {
    const entry = map.get(g.assetId) ?? { received: zero, planned: zero };
    const sum = toDecimal(g._sum.amount);
    if ((RECEIVED_STATUSES as readonly string[]).includes(g.status)) {
      entry.received = entry.received.plus(sum);
    } else {
      entry.planned = entry.planned.plus(sum);
    }
    map.set(g.assetId, entry);
  }
  return map;
}

/**
 * Снимок по портфелю: активы + их метрики, посчитанные одним проходом.
 * Валюта не конвертируется — мультивалютная переоценка в roadmap.
 */
export async function getPortfolioSnapshot(portfolioId: string): Promise<{
  assets: AssetMetrics[];
  totals: {
    currentValue: Prisma.Decimal;
    incomeReceived: Prisma.Decimal;
    incomePlanned: Prisma.Decimal;
    costBasis: Prisma.Decimal;
  };
}> {
  const assets = await prisma.asset.findMany({
    where: { portfolioId },
    orderBy: { openedAt: 'asc' },
    select: {
      id: true,
      currency: true,
      quantity: true,
      status: true,
      metadata: true,
    },
  });

  const ids = assets.map((a) => a.id);
  const [latest, first, income] = await Promise.all([
    latestValuationsByAsset(ids),
    firstValuationsByAsset(ids),
    incomeByAsset(ids),
  ]);

  const rows: AssetMetrics[] = assets.map((asset) => {
    const latestValuation = latest.get(asset.id) ?? null;
    const incomeRow = income.get(asset.id) ?? { received: zero, planned: zero };
    const costBasis = costBasisFromMetadata(asset.metadata) ?? first.get(asset.id) ?? null;
    const currentValue = latestValuation?.value ?? null;

    const unrealizedPnl =
      currentValue && costBasis ? currentValue.minus(costBasis) : null;

    const totalReturnPct =
      currentValue && costBasis && costBasis.greaterThan(0)
        ? currentValue.plus(incomeRow.received).minus(costBasis).div(costBasis).times(100).toNumber()
        : null;

    return {
      assetId: asset.id,
      currency: asset.currency,
      quantity: asset.quantity,
      latestValuation,
      currentValue,
      costBasis,
      incomeReceived: incomeRow.received,
      incomePlanned: incomeRow.planned,
      unrealizedPnl,
      totalReturnPct,
    };
  });

  // Складываем только активы одной валюты с базовой — TODO: FX-курсы.
  const totals = rows.reduce(
    (acc, row) => {
      if (row.currentValue) acc.currentValue = acc.currentValue.plus(row.currentValue);
      if (row.costBasis) acc.costBasis = acc.costBasis.plus(row.costBasis);
      acc.incomeReceived = acc.incomeReceived.plus(row.incomeReceived);
      acc.incomePlanned = acc.incomePlanned.plus(row.incomePlanned);
      return acc;
    },
    { currentValue: zero, incomeReceived: zero, incomePlanned: zero, costBasis: zero },
  );

  return { assets: rows, totals };
}

/**
 * Текущая стоимость одной позиции. Используется в карточке актива и на API.
 * Ничего не пишет в Asset — источник истины остаётся Valuation.
 */
export async function getAssetMetrics(assetId: string): Promise<AssetMetrics | null> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { id: true, currency: true, quantity: true, metadata: true },
  });
  if (!asset) return null;

  const [latest, first, income] = await Promise.all([
    latestValuationsByAsset([asset.id]),
    firstValuationsByAsset([asset.id]),
    incomeByAsset([asset.id]),
  ]);

  const latestValuation = latest.get(asset.id) ?? null;
  const incomeRow = income.get(asset.id) ?? { received: zero, planned: zero };
  const costBasis = costBasisFromMetadata(asset.metadata) ?? first.get(asset.id) ?? null;
  const currentValue = latestValuation?.value ?? null;
  const unrealizedPnl = currentValue && costBasis ? currentValue.minus(costBasis) : null;
  const totalReturnPct =
    currentValue && costBasis && costBasis.greaterThan(0)
      ? currentValue.plus(incomeRow.received).minus(costBasis).div(costBasis).times(100).toNumber()
      : null;

  return {
    assetId: asset.id,
    currency: asset.currency,
    quantity: asset.quantity,
    latestValuation,
    currentValue,
    costBasis,
    incomeReceived: incomeRow.received,
    incomePlanned: incomeRow.planned,
    unrealizedPnl,
    totalReturnPct,
  };
}

/**
 * Закрытие позиции: status=closed + closedAt. Cashflow и Valuation остаются
 * (onDelete: Restrict в схеме не даст их случайно снести).
 */
export async function closeAsset(assetId: string, closedAt: Date = new Date()): Promise<void> {
  await prisma.asset.update({
    where: { id: assetId },
    data: { status: 'closed', closedAt },
  });
}

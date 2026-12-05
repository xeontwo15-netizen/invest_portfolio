import { unstable_cache } from 'next/cache';

import { resolveDefaultPortfolioId } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { getPortfolioSnapshot } from '@/lib/portfolio-metrics';
import { recallSnapshot, rememberSnapshot } from '@/lib/screens/freshness';

/**
 * Данные главного экрана.
 *
 * Требование «< 2 c при наличии кеша» решается здесь:
 *  - тяжёлая агрегация (три запроса по Valuation/Cashflow) обёрнута в
 *    unstable_cache с revalidate 60 c и тегом портфеля;
 *  - модель НЕ кеширует цену в Asset — кеш живёт только на уровне рендера,
 *    поэтому «на лету» остаётся правдой схемы (см. lib/portfolio-metrics.ts).
 *
 * Всё, что уходит в unstable_cache, приводится к plain-типам (числа/ISO-даты):
 * Prisma.Decimal не сериализуется в кеш Next и молча превращается в {}.
 */

const CACHE_TTL_SECONDS = 60;
const STALE_PRICE_DAYS = 7;
const INCOME_TYPES = ['dividend', 'coupon', 'rent', 'interest'] as const;
const PLANNED_STATUSES = ['planned', 'expected'] as const;

export type DashboardAssetRow = {
  id: string;
  name: string;
  type: string;
  subtype: string | null;
  unit: string;
  quantity: number;
  currency: string;
  openedAt: string;
  status: string;
  currentValue: number | null;
  valueDate: string | null;
  incomeReceived: number;
  incomePlanned: number;
  totalReturnPct: number | null;
  /** Последняя оценка старше недели — цена «не сегодняшняя». */
  isPriceStale: boolean;
};

export type NextPayment = {
  id: string;
  assetId: string;
  assetName: string;
  type: string;
  amount: number;
  currency: string;
  date: string;
};

export type DashboardPayload = {
  portfolioId: string;
  portfolioName: string;
  baseCurrency: string;
  assets: DashboardAssetRow[];
  totals: {
    currentValue: number;
    incomeReceived: number;
    incomePlanned: number;
    costBasis: number;
    unrealizedPnl: number;
    totalReturnPct: number | null;
  };
  /** Пассивный доход за год вперёд (по плановым выплатам). */
  passiveIncomeNextYear: number;
  nextPayment: NextPayment | null;
  /** Активы в разных валютах: суммы складывать нельзя, UI обязан предупредить. */
  currenciesMixed: boolean;
  computedAt: string;
};

function daysBetween(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

async function readDashboard(portfolioId: string): Promise<DashboardPayload> {
  const portfolio = await prisma.portfolio.findUnique({
    where: { id: portfolioId },
    select: { id: true, name: true, baseCurrency: true },
  });
  if (!portfolio) throw new Error(`Портфель ${portfolioId} не найден`);

  const assets = await prisma.asset.findMany({
    where: { portfolioId, status: { not: 'closed' } },
    orderBy: [{ openedAt: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, type: true, subtype: true, unit: true, quantity: true, currency: true, openedAt: true, status: true },
  });

  const assetIds = assets.map((a) => a.id);
  const snapshot = await getPortfolioSnapshot(portfolioId);
  const metricsById = new Map(snapshot.assets.map((row) => [row.assetId, row]));

  const now = new Date();
  const horizon = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());

  const [plannedAgg, nextPayment] = await Promise.all([
    assetIds.length === 0
      ? Promise.resolve({ _sum: { amount: null } })
      : prisma.cashflow.aggregate({
          where: {
            assetId: { in: assetIds },
            type: { in: [...INCOME_TYPES] },
            status: { in: [...PLANNED_STATUSES] },
            dateExpected: { gte: now, lt: horizon },
          },
          _sum: { amount: true },
        }),
    assetIds.length === 0
      ? Promise.resolve(null)
      : prisma.cashflow.findFirst({
          where: {
            assetId: { in: assetIds },
            type: { in: [...INCOME_TYPES] },
            status: { in: [...PLANNED_STATUSES] },
            dateExpected: { gte: now },
          },
          orderBy: { dateExpected: 'asc' },
          select: { id: true, assetId: true, type: true, amount: true, currency: true, dateExpected: true, asset: { select: { name: true } } },
        }),
  ]);

  const rows: DashboardAssetRow[] = assets.map((asset) => {
    const metric = metricsById.get(asset.id);
    const valueDate = metric?.latestValuation?.date ?? null;
    return {
      id: asset.id,
      name: asset.name,
      type: asset.type,
      subtype: asset.subtype,
      unit: asset.unit,
      quantity: Number(asset.quantity),
      currency: asset.currency,
      openedAt: asset.openedAt.toISOString(),
      status: asset.status,
      currentValue: metric?.currentValue ? metric.currentValue.toNumber() : null,
      valueDate: valueDate ? valueDate.toISOString() : null,
      incomeReceived: metric ? metric.incomeReceived.toNumber() : 0,
      incomePlanned: metric ? metric.incomePlanned.toNumber() : 0,
      totalReturnPct: metric?.totalReturnPct ?? null,
      isPriceStale: valueDate ? daysBetween(now, valueDate) > STALE_PRICE_DAYS : false,
    };
  });

  const totals = rows.reduce(
    (acc, row) => {
      if (row.currentValue !== null) acc.currentValue += row.currentValue;
      if (row.totalReturnPct !== null) acc.returnPctSum += row.totalReturnPct;
      acc.incomeReceived += row.incomeReceived;
      acc.incomePlanned += row.incomePlanned;
      return acc;
    },
    { currentValue: 0, incomeReceived: 0, incomePlanned: 0, returnPctSum: 0 },
  );

  // Себестоимость берём из метрик: у закрытых активов она в итоги не входит.
  const costBasis = assets.reduce((sum, asset) => {
    const basis = metricsById.get(asset.id)?.costBasis;
    return basis ? sum + basis.toNumber() : sum;
  }, 0);
  const unrealizedPnl = costBasis > 0 ? totals.currentValue - costBasis : 0;
  // Средняя доходность по активам, где её можно посчитать, — не «взвешенная по
  // деньгам»: для последней нужна база по каждому активу, она есть в деталке.
  const withReturn = rows.filter((row) => row.totalReturnPct !== null);
  const totalReturnPct =
    withReturn.length > 0 ? withReturn.reduce((sum, row) => sum + (row.totalReturnPct ?? 0), 0) / withReturn.length : null;

  const currencies = new Set(rows.map((row) => row.currency));

  return {
    portfolioId: portfolio.id,
    portfolioName: portfolio.name,
    baseCurrency: portfolio.baseCurrency,
    assets: rows,
    totals: {
      currentValue: totals.currentValue,
      incomeReceived: totals.incomeReceived,
      incomePlanned: totals.incomePlanned,
      costBasis,
      unrealizedPnl,
      totalReturnPct,
    },
    passiveIncomeNextYear: Number(plannedAgg._sum.amount ?? 0),
    nextPayment: nextPayment
      ? {
          id: nextPayment.id,
          assetId: nextPayment.assetId,
          assetName: nextPayment.asset.name,
          type: nextPayment.type,
          amount: nextPayment.amount.toNumber(),
          currency: nextPayment.currency,
          date: nextPayment.dateExpected.toISOString(),
        }
      : null,
    currenciesMixed: currencies.size > 1,
    computedAt: new Date().toISOString(),
  };
}

/**
 * Кешированное чтение. Тег `dashboard:<portfolioId>` позволит сбрасывать
 * кеш из API-роутов после импорта/добавления актива (revalidateTag).
 */
const readDashboardCached = unstable_cache(
  async (portfolioId: string) => readDashboard(portfolioId),
  ['dashboard'],
  { revalidate: CACHE_TTL_SECONDS, tags: ['dashboard'] },
);

export type DashboardScreen =
  | { kind: 'empty' }
  | { kind: 'no-portfolio' }
  | { kind: 'ready'; data: DashboardPayload; fromCache: boolean }
  | { kind: 'stale'; data: DashboardPayload; staleSince: string; error: string };

/**
 * Возвращает состояние экрана вместо исключения: страница обязана нарисовать
 * баннер «данные на вчера» и кнопку «Повторить», а не 500.
 */
export async function loadDashboardScreen(userId: string): Promise<DashboardScreen> {
  const portfolioId = await resolveDefaultPortfolioId(userId);
  if (!portfolioId) return { kind: 'no-portfolio' };

  try {
    const data = await readDashboardCached(portfolioId);
    rememberSnapshot(`dashboard:${portfolioId}`, data);
    return { kind: 'ready', data, fromCache: false };
  } catch (error) {
    const cached = cachedFallback(portfolioId);
    if (cached) {
      return {
        kind: 'stale',
        data: cached.data,
        staleSince: cached.at.toISOString(),
        error: error instanceof Error ? error.message : 'Нет связи с базой данных',
      };
    }
    throw error;
  }
}

function cachedFallback(portfolioId: string): { data: DashboardPayload; at: Date } | null {
  return recallSnapshot<DashboardPayload>(`dashboard:${portfolioId}`);
}

export async function loadDashboardForPortfolio(portfolioId: string): Promise<DashboardPayload> {
  return readDashboardCached(portfolioId);
}

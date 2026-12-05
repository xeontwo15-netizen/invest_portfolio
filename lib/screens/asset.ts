import { prisma } from '@/lib/prisma';
import { getAssetMetrics } from '@/lib/portfolio-metrics';

/**
 * Данные карточки актива.
 *
 * Правило схемы: текущая цена — это последняя Valuation, а не поле в Asset.
 * Поэтому график строится ровно по Valuation, а «доходность» считается на
 * лету (см. getAssetMetrics). Комиссии достаём из Valuation: брокерская и
 * биржевая хранятся раздельно, суммы показываем и вместе, и по частям —
 * иначе пользователь не понимает, почему «доходность» меньше ожидаемой.
 */

const CHART_POINTS = 24;

export type ValuationPoint = { date: string; value: number; price: number | null };

export type AssetCashflowRow = {
  id: string;
  type: string;
  amount: number;
  currency: string;
  dateExpected: string;
  dateActual: string | null;
  status: string;
  isReceived: boolean;
  isIncome: boolean;
  recurrence: string;
};

export type AssetDetail = {
  id: string;
  name: string;
  type: string;
  subtype: string | null;
  unit: string;
  quantity: number;
  currency: string;
  status: string;
  openedAt: string;
  closedAt: string | null;
  portfolioId: string;
  portfolioName: string;
  metrics: {
    currentValue: number | null;
    costBasis: number | null;
    unrealizedPnl: number | null;
    totalReturnPct: number | null;
    incomeReceived: number;
    incomePlanned: number;
    valueDate: string | null;
    /** Годовая доходность к текущей стоимости, % — «сколько приносит в год». */
    currentYieldPct: number | null;
  };
  chart: ValuationPoint[];
  cashflows: AssetCashflowRow[];
  commissions: { broker: number; exchange: number; total: number };
  nextPayment: { amount: number; currency: string; date: string; type: string } | null;
};

const INCOME_TYPES = new Set(['dividend', 'coupon', 'rent', 'interest']);
const RECEIVED_STATUSES = new Set(['received', 'partially_received']);

export async function loadAssetDetail(assetId: string): Promise<AssetDetail | null> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      name: true,
      type: true,
      subtype: true,
      unit: true,
      quantity: true,
      currency: true,
      status: true,
      openedAt: true,
      closedAt: true,
      portfolio: { select: { id: true, name: true } },
    },
  });
  if (!asset) return null;

  const now = new Date();

  const [metrics, valuations, cashflows, commissionAgg, nextPayment] = await Promise.all([
    getAssetMetrics(assetId),
    prisma.valuation.findMany({
      where: { assetId },
      orderBy: { date: 'asc' },
      take: CHART_POINTS,
      select: { date: true, value: true, price: true },
    }),
    prisma.cashflow.findMany({
      where: { assetId },
      orderBy: [{ dateExpected: 'desc' }, { createdAt: 'desc' }],
      take: 50,
      select: { id: true, type: true, amount: true, currency: true, dateExpected: true, dateActual: true, status: true, recurrence: true },
    }),
    prisma.valuation.aggregate({
      where: { assetId },
      _sum: { commission: true, exchangeCommission: true },
    }),
    prisma.cashflow.findFirst({
      where: {
        assetId,
        type: { in: ['dividend', 'coupon', 'rent', 'interest'] },
        status: { in: ['planned', 'expected'] },
        dateExpected: { gte: now },
      },
      orderBy: { dateExpected: 'asc' },
      select: { amount: true, currency: true, dateExpected: true, type: true },
    }),
  ]);

  const chart: ValuationPoint[] = valuations.map((row) => ({
    date: row.date.toISOString(),
    value: row.value.toNumber(),
    price: row.price ? row.price.toNumber() : null,
  }));

  const currentValue = metrics?.currentValue ? metrics.currentValue.toNumber() : null;
  const incomeReceived = metrics ? metrics.incomeReceived.toNumber() : 0;

  // Годовая доходность = подтверждённый доход за всё время / стоимость.
  // Это не «ставка купона»: для новых позиций цифра будет занижена — так и
  // должно быть, пока нет Transaction и периода владения.
  const currentYieldPct = currentValue && currentValue > 0 ? (incomeReceived / currentValue) * 100 : null;

  const brokerCommission = Number(commissionAgg._sum.commission ?? 0);
  const exchangeCommission = Number(commissionAgg._sum.exchangeCommission ?? 0);

  return {
    id: asset.id,
    name: asset.name,
    type: asset.type,
    subtype: asset.subtype,
    unit: asset.unit,
    quantity: Number(asset.quantity),
    currency: asset.currency,
    status: asset.status,
    openedAt: asset.openedAt.toISOString(),
    closedAt: asset.closedAt ? asset.closedAt.toISOString() : null,
    portfolioId: asset.portfolio.id,
    portfolioName: asset.portfolio.name,
    metrics: {
      currentValue,
      costBasis: metrics?.costBasis ? metrics.costBasis.toNumber() : null,
      unrealizedPnl: metrics?.unrealizedPnl ? metrics.unrealizedPnl.toNumber() : null,
      totalReturnPct: metrics?.totalReturnPct ?? null,
      incomeReceived,
      incomePlanned: metrics ? metrics.incomePlanned.toNumber() : 0,
      valueDate: metrics?.latestValuation?.date.toISOString() ?? null,
      currentYieldPct,
    },
    chart,
    cashflows: cashflows.map((row) => ({
      id: row.id,
      type: row.type,
      amount: row.amount.toNumber(),
      currency: row.currency,
      dateExpected: row.dateExpected.toISOString(),
      dateActual: row.dateActual ? row.dateActual.toISOString() : null,
      status: row.status,
      isReceived: RECEIVED_STATUSES.has(row.status),
      isIncome: INCOME_TYPES.has(row.type),
      recurrence: row.recurrence,
    })),
    commissions: { broker: brokerCommission, exchange: exchangeCommission, total: brokerCommission + exchangeCommission },
    nextPayment: nextPayment
      ? {
          amount: nextPayment.amount.toNumber(),
          currency: nextPayment.currency,
          date: nextPayment.dateExpected.toISOString(),
          type: nextPayment.type,
        }
      : null,
  };
}

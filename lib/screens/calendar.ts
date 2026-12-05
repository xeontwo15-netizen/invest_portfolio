import { resolveDefaultPortfolioId } from '@/lib/access';
import { prisma } from '@/lib/prisma';

/**
 * Календарь дивидендов и купонов.
 *
 * Считается по Cashflow, а не по «прогнозу доходности»: каждая выплата — это
 * запись со своими датами. Поэтому прогноз и факт стоят рядом на одной дате:
 *  - dateExpected — когда должны заплатить (прогноз);
 *  - dateActual — когда реально пришло (факт);
 *  - status — planned | expected | received | partially_received | cancelled.
 *
 * Окно ограничено: месяц + годовые суммы для полосы обзора. Год тянем одним
 * запросом и агрегируем в памяти — у одного пользователя это сотни строк.
 */

const INCOME_TYPES = ['dividend', 'coupon', 'rent', 'interest'] as const;
const RECEIVED_STATUSES = new Set(['received', 'partially_received']);
const CANCELLED_STATUSES = new Set(['cancelled']);

export type CalendarItem = {
  id: string;
  assetId: string;
  assetName: string;
  assetType: string;
  type: string;
  amount: number;
  currency: string;
  date: string;
  status: string;
  isReceived: boolean;
  isCancelled: boolean;
  recurrence: string;
};

export type CalendarMonthTotals = { planned: number; received: number };

export type CalendarData = {
  year: number;
  month: number;
  baseCurrency: string;
  items: CalendarItem[];
  totals: CalendarMonthTotals;
  /** По месяцам года: для полосы «прогноз против факта». */
  yearMonths: { month: number; planned: number; received: number }[];
  upcoming: CalendarItem[];
};

function startOfMonth(year: number, month: number): Date {
  return new Date(year, month - 1, 1);
}

function endOfMonth(year: number, month: number): Date {
  return new Date(year, month, 1);
}

function isReceived(status: string): boolean {
  return RECEIVED_STATUSES.has(status);
}

export async function loadCalendar(userId: string, year: number, month: number): Promise<CalendarData | null> {
  const portfolioId = await resolveDefaultPortfolioId(userId);
  if (!portfolioId) return null;

  const portfolio = await prisma.portfolio.findUnique({
    where: { id: portfolioId },
    select: { baseCurrency: true },
  });

  const monthStart = startOfMonth(year, month);
  const monthEnd = endOfMonth(year, month);
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year + 1, 0, 1);

  const select = {
    id: true,
    assetId: true,
    type: true,
    amount: true,
    currency: true,
    dateExpected: true,
    dateActual: true,
    status: true,
    recurrence: true,
    asset: { select: { name: true, type: true } },
  } as const;

  const [yearRows, upcomingRows] = await Promise.all([
    prisma.cashflow.findMany({
      where: {
        asset: { portfolioId },
        type: { in: [...INCOME_TYPES] },
        OR: [
          { dateExpected: { gte: yearStart, lt: yearEnd } },
          { dateActual: { gte: yearStart, lt: yearEnd } },
        ],
      },
      select,
      orderBy: { dateExpected: 'asc' },
    }),
    prisma.cashflow.findMany({
      where: {
        asset: { portfolioId },
        type: { in: [...INCOME_TYPES] },
        status: { in: ['planned', 'expected'] },
        dateExpected: { gte: new Date() },
      },
      select,
      orderBy: { dateExpected: 'asc' },
      take: 6,
    }),
  ]);

  const toItem = (row: (typeof yearRows)[number]): CalendarItem => {
    // Дата показа: фактическая, если выплата уже получена и известна.
    const date = isReceived(row.status) && row.dateActual ? row.dateActual : row.dateExpected;
    return {
      id: row.id,
      assetId: row.assetId,
      assetName: row.asset.name,
      assetType: row.asset.type,
      type: row.type,
      amount: row.amount.toNumber(),
      currency: row.currency,
      date: date.toISOString(),
      status: row.status,
      isReceived: isReceived(row.status),
      isCancelled: CANCELLED_STATUSES.has(row.status),
      recurrence: row.recurrence,
    };
  };

  const yearItems = yearRows.map(toItem);

  const items = yearItems.filter((item) => {
    const date = new Date(item.date);
    return date >= monthStart && date < monthEnd;
  });

  const totals = items.reduce(
    (acc, item) => {
      if (item.isCancelled) return acc;
      if (item.isReceived) acc.received += item.amount;
      else acc.planned += item.amount;
      return acc;
    },
    { planned: 0, received: 0 },
  );

  const yearMonths = Array.from({ length: 12 }, (_, index) => {
    const from = new Date(year, index, 1);
    const to = new Date(year, index + 1, 1);
    return yearItems.reduce(
      (acc, item) => {
        const date = new Date(item.date);
        if (date < from || date >= to || item.isCancelled) return acc;
        if (item.isReceived) acc.received += item.amount;
        else acc.planned += item.amount;
        return acc;
      },
      { month: index + 1, planned: 0, received: 0 },
    );
  });

  return {
    year,
    month,
    baseCurrency: portfolio?.baseCurrency ?? 'RUB',
    items,
    totals,
    yearMonths,
    upcoming: upcomingRows.map(toItem),
  };
}

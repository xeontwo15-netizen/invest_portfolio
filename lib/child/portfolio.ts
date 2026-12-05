/**
 * Демо-портфель ребёнка: виртуальные деньги и учебные сделки.
 *
 * Инварианты:
 * 1. Демо-баланс и демо-активы физически не связаны с реальным `Portfolio`
 *    родителя — это разные таблицы, случайно смешать их нельзя.
 * 2. Ребёнок «покупает» по цене MOEX ISS (или учебной заглушке, если биржа
 *    недоступна). Цена покупки фиксируется в `buyPrice`, текущая — в
 *    `currentPrice` при каждом чтении портфеля.
 * 3. Сделки не могут уводить баланс в минус и не могут продать больше, чем есть.
 * 4. Тариф семьи: `free` — ограниченное число демо-сделок, `pro` — без лимита.
 *
 * Деньги считаем в `Prisma.Decimal`, в наружу отдаём числа с округлением до копеек:
 * ребёнку не нужны 6 знаков после запятой, а бухгалтерская точность здесь не цель.
 */

import { Prisma } from '@prisma/client'

import { prisma } from '@/lib/prisma'
import { getQuote, getQuotes, DEMO_TICKERS, TICKER_NAMES, type DemoTicker, type Quote } from '@/lib/moex'

import type { Plan } from './progress'

/** Сколько демо-сделок доступно на бесплатном тарифе. */
export const FREE_TRADE_LIMIT = 3
/** Стартовый капитал демо-портфеля. */
export const STARTING_BALANCE = 10_000
/** Минимальный лот, чтобы ребёнок не «покупал» 0.0001 акции. */
export const MIN_QUANTITY = 0.01

export class DemoPortfolioError extends Error {
  constructor(
    readonly code:
      | 'not_found'
      | 'invalid_ticker'
      | 'invalid_quantity'
      | 'insufficient_funds'
      | 'insufficient_position'
      | 'trade_limit'
      | 'price_unavailable',
    message: string,
  ) {
    super(message)
    this.name = 'DemoPortfolioError'
  }
}

export type DemoAssetView = {
  id: string
  type: 'stock' | 'piggy_bank' | 'deposit' | 'other'
  name: string
  ticker: string | null
  quantity: number
  buyPrice: number
  currentPrice: number
  value: number
  profit: number
  profitPercent: number
}

export type DemoPortfolioView = {
  portfolioId: string
  childId: string
  balance: number
  investedValue: number
  totalValue: number
  totalProfit: number
  totalProfitPercent: number
  tradesCount: number
  tradesLimit: number | null
  tradesLeft: number | null
  assets: DemoAssetView[]
  quotes: {
    source: 'moex' | 'fallback'
    asOf: string
    /** true, если хотя бы одна цена — учебная заглушка. */
    mixed: boolean
  }
  shop: Array<{ ticker: DemoTicker; name: string; price: number; source: 'moex' | 'fallback' }>
}

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === 'number' ? value : Number(value.toString())
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function decimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(round2(value))
}

/**
 * Портфель создаётся лениво: ребёнок мог быть создан до того, как включили
 * детский режим, и баланс ему всё равно положен.
 */
export async function ensureDemoPortfolio(childId: string) {
  const existing = await prisma.demoPortfolio.findUnique({ where: { childId } })
  if (existing) return existing

  return prisma.demoPortfolio.create({
    data: { childId, balance: decimal(STARTING_BALANCE) },
  })
}

function tradesLimit(plan: Plan): number | null {
  return plan === 'pro' ? null : FREE_TRADE_LIMIT
}

/**
 * Пересчитывает текущие цены по позициям и собирает вид портфеля.
 * Список котировок тянем один раз на запрос — не по запросу на актив.
 */
export async function getDemoPortfolio(
  childId: string,
  plan: Plan,
): Promise<DemoPortfolioView> {
  const portfolio = await ensureDemoPortfolio(childId)
  const assets = await prisma.demoAsset.findMany({
    where: { portfolioId: portfolio.id },
    orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
  })

  const tickers = Array.from(
    new Set(
      assets
        .map((asset) => asset.ticker)
        .filter((ticker): ticker is DemoTicker =>
          (DEMO_TICKERS as readonly string[]).includes(ticker ?? ''),
        ),
    ),
  )
  const quotes = tickers.length > 0 ? await getQuotes(tickers) : []
  const shopQuotes = await getQuotes()
  const quoteByTicker = new Map(quotes.map((quote) => [quote.ticker, quote]))

  // Обновляем currentPrice только у акций: копилка и вклад растут по своим правилам.
  const views: DemoAssetView[] = []
  for (const asset of assets) {
    const quote = asset.ticker ? quoteByTicker.get(asset.ticker as DemoTicker) : undefined
    const currentPrice = quote ? quote.price : toNumber(asset.currentPrice)
    const quantity = toNumber(asset.quantity)
    const buyPrice = toNumber(asset.buyPrice)
    const value = round2(currentPrice * quantity)
    const cost = round2(buyPrice * quantity)
    const profit = round2(value - cost)

    if (quote && quote.price !== toNumber(asset.currentPrice)) {
      await prisma.demoAsset.update({
        where: { id: asset.id },
        data: { currentPrice: decimal(quote.price) },
      })
    }

    views.push({
      id: asset.id,
      type: asset.type,
      name: asset.name,
      ticker: asset.ticker,
      quantity: round2(quantity),
      buyPrice: round2(buyPrice),
      currentPrice: round2(currentPrice),
      value,
      profit,
      profitPercent: cost > 0 ? round2((profit / cost) * 100) : 0,
    })
  }

  const balance = toNumber(portfolio.balance)
  const investedValue = round2(views.reduce((sum, asset) => sum + asset.value, 0))
  const totalValue = round2(balance + investedValue)
  const totalCost = round2(
    assets.reduce((sum, asset) => sum + toNumber(asset.buyPrice) * toNumber(asset.quantity), 0),
  )
  const totalProfit = round2(investedValue - totalCost)

  return {
    portfolioId: portfolio.id,
    childId,
    balance: round2(balance),
    investedValue,
    totalValue,
    totalProfit,
    totalProfitPercent: totalCost > 0 ? round2((totalProfit / totalCost) * 100) : 0,
    tradesCount: portfolio.tradesCount,
    tradesLimit: tradesLimit(plan),
    tradesLeft: tradesLimit(plan) === null ? null : Math.max(0, FREE_TRADE_LIMIT - portfolio.tradesCount),
    assets: views,
    quotes: {
      source: shopQuotes.some((quote) => quote.source === 'fallback') ? 'fallback' : 'moex',
      asOf: (shopQuotes[0]?.asOf ?? new Date()).toISOString(),
      mixed: shopQuotes.some((quote) => quote.source === 'fallback'),
    },
    shop: shopQuotes.map((quote) => ({
      ticker: quote.ticker,
      name: TICKER_NAMES[quote.ticker],
      price: round2(quote.price),
      source: quote.source,
    })),
  }
}

export type TradeInput = {
  ticker: string
  side: 'buy' | 'sell'
  quantity: number
}

export type TradeResult = {
  side: 'buy' | 'sell'
  ticker: DemoTicker
  name: string
  quantity: number
  price: number
  total: number
  balanceAfter: number
}

/**
 * Учебная сделка. Позиции по одному тикеру усредняются: покупаем ещё —
 * пересчитываем среднюю цену покупки, чтобы прибыль считалась честно.
 */
export async function executeDemoTrade(
  childId: string,
  plan: Plan,
  input: TradeInput,
): Promise<TradeResult> {
  if (!(DEMO_TICKERS as readonly string[]).includes(input.ticker)) {
    throw new DemoPortfolioError('invalid_ticker', 'Такого тикера нет в учебном магазине')
  }
  if (!Number.isFinite(input.quantity) || input.quantity < MIN_QUANTITY) {
    throw new DemoPortfolioError('invalid_quantity', 'Количество должно быть больше нуля')
  }

  const ticker = input.ticker as DemoTicker
  const quote = await getQuote(ticker)
  if (!quote || quote.price <= 0) {
    throw new DemoPortfolioError('price_unavailable', 'Не удалось получить цену, попробуйте позже')
  }

  const portfolio = await ensureDemoPortfolio(childId)
  const limit = tradesLimit(plan)
  if (limit !== null && portfolio.tradesCount >= limit) {
    throw new DemoPortfolioError(
      'trade_limit',
      `На бесплатном тарифе доступно ${limit} демо-сделки. Оформите Pro, чтобы торговать без ограничений.`,
    )
  }

  const quantity = round2(input.quantity)
  const price = round2(quote.price)
  const total = round2(price * quantity)
  const balance = toNumber(portfolio.balance)

  const existing = await prisma.demoAsset.findFirst({
    where: { portfolioId: portfolio.id, ticker },
  })

  if (input.side === 'buy') {
    if (total > balance) {
      throw new DemoPortfolioError('insufficient_funds', 'Не хватает виртуальных денег на покупку')
    }

    const previousQuantity = existing ? toNumber(existing.quantity) : 0
    const previousCost = existing ? toNumber(existing.buyPrice) * previousQuantity : 0
    const newQuantity = round2(previousQuantity + quantity)
    const newBuyPrice = round2((previousCost + total) / newQuantity)

    if (existing) {
      await prisma.demoAsset.update({
        where: { id: existing.id },
        data: {
          quantity: decimal(newQuantity),
          buyPrice: decimal(newBuyPrice),
          currentPrice: decimal(price),
        },
      })
    } else {
      await prisma.demoAsset.create({
        data: {
          portfolioId: portfolio.id,
          type: 'stock',
          name: TICKER_NAMES[ticker],
          ticker,
          quantity: decimal(quantity),
          buyPrice: decimal(price),
          currentPrice: decimal(price),
        },
      })
    }
  } else {
    if (!existing || toNumber(existing.quantity) < quantity) {
      throw new DemoPortfolioError('insufficient_position', 'Столько акций у тебя нет')
    }

    const remaining = round2(toNumber(existing.quantity) - quantity)
    if (remaining <= 0) {
      await prisma.demoAsset.delete({ where: { id: existing.id } })
    } else {
      await prisma.demoAsset.update({
        where: { id: existing.id },
        data: { quantity: decimal(remaining), currentPrice: decimal(price) },
      })
    }
  }

  const balanceAfter = round2(input.side === 'buy' ? balance - total : balance + total)
  await prisma.demoPortfolio.update({
    where: { id: portfolio.id },
    data: { balance: decimal(balanceAfter), tradesCount: { increment: 1 } },
  })

  return {
    side: input.side,
    ticker,
    name: TICKER_NAMES[ticker],
    quantity,
    price,
    total,
    balanceAfter,
  }
}

/** Добавляет к балансу виртуальные деньги — пригодится в копилке и вкладах. */
export async function changeDemoBalance(
  tx: Prisma.TransactionClient,
  portfolioId: string,
  delta: number,
): Promise<void> {
  const portfolio = await tx.demoPortfolio.findUniqueOrThrow({ where: { id: portfolioId } })
  const next = round2(toNumber(portfolio.balance) + delta)
  if (next < 0) {
    throw new DemoPortfolioError('insufficient_funds', 'Не хватает виртуальных денег')
  }
  await tx.demoPortfolio.update({ where: { id: portfolioId }, data: { balance: decimal(next) } })
}

/** Отмечает в активах учебный вклад или копилку — чтобы они были видны в портфеле. */
export async function upsertLearningAsset(
  tx: Prisma.TransactionClient,
  portfolioId: string,
  input: { type: 'piggy_bank' | 'deposit'; name: string; amount: number },
): Promise<void> {
  const existing = await tx.demoAsset.findFirst({
    where: { portfolioId, type: input.type, name: input.name },
  })

  if (existing) {
    await tx.demoAsset.update({
      where: { id: existing.id },
      data: {
        quantity: decimal(1),
        buyPrice: decimal(toNumber(existing.buyPrice) + input.amount),
        currentPrice: decimal(toNumber(existing.buyPrice) + input.amount),
      },
    })
    return
  }

  await tx.demoAsset.create({
    data: {
      portfolioId,
      type: input.type,
      name: input.name,
      quantity: decimal(1),
      buyPrice: decimal(input.amount),
      currentPrice: decimal(input.amount),
    },
  })
}

/** Котировка для одной позиции — вынесено для тестов и для `GET /api/child/portfolio`. */
export async function quoteFor(ticker: string): Promise<Quote | null> {
  return getQuote(ticker)
}

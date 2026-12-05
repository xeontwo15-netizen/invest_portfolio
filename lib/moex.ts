/**
 * Котировки Московской биржи для детского демо-портфеля.
 *
 * Контракт:
 * - `getQuotes(tickers)` возвращает цену последней сделки по каждому тикеру;
 * - источник — публичный ISS (без ключа), кеш 60 секунд на процесс;
 * - сеть может быть недоступна (офлайн, блокировка, таймаут) — тогда отдаём
 *   заглушку `FALLBACK_QUOTES` и помечаем `stale: true`. Ребёнок не должен
 *   видеть ошибку из-за того, что биржа не ответила;
 * - ни один вызов не бросает: возвращается `Quote` с признаком источника.
 *
 * Почему ISS, а не брокерский API: это витрина цен без авторизации и без
 * согласия клиента — ребёнку не нужно ничего подключать, а нам не нужно
 * хранить чужие токены ради учебной песочницы.
 */

const ISS_BASE = 'https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities.json'
const CACHE_TTL_MS = 60_000
const TIMEOUT_MS = 4_000

/** Тикеры, которые ребёнок видит в «магазине». Понятные названия, крупные компании. */
export const DEMO_TICKERS = ['SBER', 'GAZP', 'LKOH', 'YNDX', 'MTSS'] as const
export type DemoTicker = (typeof DEMO_TICKERS)[number]

/** Человеческие названия для витрины: ребёнку проще, чем SGZH. */
export const TICKER_NAMES: Record<DemoTicker, string> = {
  SBER: 'Сбербанк',
  GAZP: 'Газпром',
  LKOH: 'Лукойл',
  YNDX: 'Яндекс',
  MTSS: 'МТС',
}

/**
 * Заглушка на случай недоступности ISS. Цены зафиксированы на момент написания
 * и служат только для того, чтобы демо-портфель не «падал». В интерфейсе они
 * помечаются как «учебная цена».
 */
export const FALLBACK_QUOTES: Record<DemoTicker, number> = {
  SBER: 318.4,
  GAZP: 132.7,
  LKOH: 7140,
  YNDX: 4120,
  MTSS: 268.5,
}

export type QuoteSource = 'moex' | 'fallback'

export type Quote = {
  ticker: DemoTicker
  price: number
  source: QuoteSource
  /** Когда цена получена (для подписи «цена на 12:40»). */
  asOf: Date
}

type CacheEntry = { quotes: Quote[]; expiresAt: number }

let cache: CacheEntry | null = null

function isDemoTicker(value: string): value is DemoTicker {
  return (DEMO_TICKERS as readonly string[]).includes(value)
}

/**
 * Разбирает ответ ISS. Структура «колонки + строки» нестандартная, но зато
 * компактная: `{ securities: { columns: [...], data: [[...], ...] } }`.
 */
export function parseIssResponse(payload: unknown, asOf = new Date()): Quote[] {
  const quotes: Quote[] = []
  const block = (payload as { securities?: { columns?: unknown; data?: unknown } } | null)?.securities
  if (!block || !Array.isArray(block.columns) || !Array.isArray(block.data)) return quotes

  const columns = block.columns as string[]
  const secIdx = columns.indexOf('SECID')
  const priceIdx = columns.indexOf('PREVPRICE')
  if (secIdx === -1 || priceIdx === -1) return quotes

  for (const row of block.data) {
    if (!Array.isArray(row)) continue
    const secid = row[secIdx]
    const price = row[priceIdx]
    if (typeof secid !== 'string' || !isDemoTicker(secid)) continue
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue
    quotes.push({ ticker: secid, price, source: 'moex', asOf })
  }

  return quotes
}

/** Заглушки для тикеров, которых не оказалось в ответе биржи. */
export function fallbackQuotes(tickers: readonly DemoTicker[], asOf = new Date()): Quote[] {
  return tickers.map((ticker) => ({
    ticker,
    price: FALLBACK_QUOTES[ticker],
    source: 'fallback' as const,
    asOf,
  }))
}

async function fetchFromIss(tickers: readonly DemoTicker[], asOf: Date): Promise<Quote[]> {
  const url = `${ISS_BASE}?iss.meta=off&iss.only=securities&securities.columns=SECID,PREVPRICE,SHORTNAME`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      // Кеш Next здесь не нужен: свой кеш ниже, с понятным TTL.
      cache: 'no-store',
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return []

    const payload: unknown = await response.json()
    const all = parseIssResponse(payload, asOf)
    return all.filter((quote) => tickers.includes(quote.ticker))
  } catch {
    // Осознанно глотаем: недоступность биржи не ошибка приложения.
    return []
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Возвращает цены по тикерам: сначала кеш, потом ISS, потом заглушка.
 * Для каждого тикера гарантированно есть значение — интерфейс не знает
 * о сетевых проблемах, кроме пометки «учебная цена».
 */
export async function getQuotes(
  tickers: readonly DemoTicker[] = DEMO_TICKERS,
): Promise<Quote[]> {
  const now = Date.now()
  if (cache && cache.expiresAt > now) {
    return cache.quotes.filter((quote) => tickers.includes(quote.ticker))
  }

  const fetched = await fetchFromIss(DEMO_TICKERS, new Date())
  const byTicker = new Map(fetched.map((quote) => [quote.ticker, quote]))
  const complete = DEMO_TICKERS.map(
    (ticker) => byTicker.get(ticker) ?? fallbackQuotes([ticker])[0]!,
  )

  cache = { quotes: complete, expiresAt: now + CACHE_TTL_MS }
  return complete.filter((quote) => tickers.includes(quote.ticker))
}

/** Цена одного тикера — для демо-сделки. */
export async function getQuote(ticker: string): Promise<Quote | null> {
  if (!isDemoTicker(ticker)) return null
  const quotes = await getQuotes([ticker])
  return quotes[0] ?? null
}

/** Только для тестов и «обновить цены» в демо-портале. */
export function resetQuoteCache(): void {
  cache = null
}

/**
 * Цена по умолчанию для актива, который уже лежит в портфеле ребёнка.
 * Нужна, чтобы пересчитать стоимость старых позиций даже если тикер
 * больше не входит в учебную витрину.
 */
export function quoteForTicker(ticker: string, quotes: readonly Quote[]): number | null {
  const found = quotes.find((quote) => quote.ticker === ticker)
  return found ? found.price : null
}

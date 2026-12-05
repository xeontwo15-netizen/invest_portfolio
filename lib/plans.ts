/**
 * Тарифы: что входит в каждый план, сколько стоит и как читать состояние
 * подписки.
 *
 * Файл сознательно без Prisma и без сети: это чистые правила, которые можно
 * протестировать и переиспользовать в UI, API и фоновом списании. Все данные
 * из БД приходят сюда аргументами — см. `lib/subscriptions.ts`.
 */

export type PlanId = 'free' | 'pro'
export type BillingPeriod = 'month' | 'year'

export type PlanLimits = {
  /** Сколько портфелей можно завести; `null` — без лимита. */
  portfolios: number | null
  /** Сколько активов всего на аккаунт; `null` — без лимита. */
  assets: number | null
  /** Сколько подключений к брокерам; `null` — все брокеры без ограничений. */
  brokerConnections: number | null
  /** Демо-сделки ребёнка; `null` — без лимита. */
  demoTrades: number | null
  /** Курсы детского режима: только вводный или все. */
  childCourses: 'intro' | 'all'
  /** Прогноз дивидендов (столбец «план») в календаре и на главной. */
  forecast: boolean
  /** Сравнение портфеля с индексами (IMOEX, S&P 500). */
  indexComparison: boolean
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: {
    portfolios: 1,
    assets: 20,
    brokerConnections: 1,
    demoTrades: 3,
    childCourses: 'intro',
    forecast: false,
    indexComparison: false,
  },
  pro: {
    portfolios: 5,
    assets: null,
    brokerConnections: null,
    demoTrades: null,
    childCourses: 'all',
    forecast: true,
    indexComparison: true,
  },
}

export const PLAN_LABEL: Record<PlanId, string> = {
  free: 'Бесплатный',
  pro: 'Pro',
}

export const PLAN_TAGLINE: Record<PlanId, string> = {
  free: 'Один портфель, чтобы попробовать',
  pro: 'Вся аналитика, все брокеры, полный детский режим',
}

/** Цены в рублях за период. Хранятся здесь, а не в БД: тариф — часть кода. */
export const PLAN_PRICES: Record<BillingPeriod, number> = {
  month: 299,
  year: 2990, // 12 месяцев по цене 10 — «два месяца в подарок»
}

/** Лимит, по которому отказано; используется в коде ошибки и в тексте. */
export type LimitKey = 'portfolios' | 'assets' | 'brokerConnections' | 'demoTrades'

export function limitFor(plan: PlanId, key: LimitKey): number | null {
  return PLAN_LIMITS[plan][key]
}

/** Человеческая формулировка для 403 LIMIT_EXCEEDED. */
export function limitMessage(key: LimitKey, limit: number, plan: PlanId): string {
  const planLabel = PLAN_LABEL[plan]
  switch (key) {
    case 'portfolios':
      return `На тарифе «${planLabel}» можно вести ${limit} ${plural(limit, ['портфель', 'портфеля', 'портфелей'])}. Оформите Pro, чтобы добавить ещё.`
    case 'assets':
      return `На тарифе «${planLabel}» можно добавить до ${limit} активов. Оформите Pro — лимит снимется.`
    case 'brokerConnections':
      return `На тарифе «${planLabel}» доступно ${limit} подключение к брокеру. Оформите Pro, чтобы подключать всех.`
    case 'demoTrades':
      return `На тарифе «${planLabel}» ребёнку доступно ${limit} ${plural(limit, ['демо-сделка', 'демо-сделки', 'демо-сделок'])}. Оформите Pro — сделки станут безлимитными.`
  }
}

export function plural(count: number, forms: [string, string, string]): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return forms[2]
  if (mod10 === 1) return forms[0]
  if (mod10 >= 2 && mod10 <= 4) return forms[1]
  return forms[2]
}

// ---------------------------------------------------------------------------
// Состояние подписки
// ---------------------------------------------------------------------------

/** Сколько дней Pro работает без оплаты, прежде чем сняться. */
export const GRACE_DAYS = 3

export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired'

/** Снимок подписки из БД — все поля, которые нужны для решения о тарифе. */
export type SubscriptionSnapshot = {
  plan: PlanId
  status: SubscriptionStatus
  interval: BillingPeriod
  periodStart: Date
  periodEnd: Date
  graceUntil: Date | null
  canceledAt: Date | null
}

export type PlanState = {
  plan: PlanId
  limits: PlanLimits
  /** `free` — подписки нет; `active` — оплачено; `grace` — платёж не прошёл, но Pro ещё работает. */
  state: 'free' | 'active' | 'grace' | 'canceled' | 'expired'
  interval: BillingPeriod | null
  periodEnd: Date | null
  graceUntil: Date | null
  /** Подписка отключена, но Pro доживает оплаченный период. */
  cancelAtPeriodEnd: boolean
}

export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime())
  const day = result.getUTCDate()
  result.setUTCMonth(result.getUTCMonth() + months)
  // 31 января + 1 месяц = 28/29 февраля: месяц не «переезжает» в март.
  if (result.getUTCDate() < day) result.setUTCDate(0)
  return result
}

/** Конец оплаченного периода от даты старта. */
export function periodEnd(start: Date, interval: BillingPeriod): Date {
  return addMonths(start, interval === 'year' ? 12 : 1)
}

/** Момент, после которого Pro снимается при неоплате. */
export function graceDeadline(periodEndDate: Date): Date {
  return new Date(periodEndDate.getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000)
}

export function priceFor(interval: BillingPeriod): number {
  return PLAN_PRICES[interval]
}

/** Строка для API ЮKassa: деньги передаются как «299.00», не как число. */
export function formatAmount(amount: number): string {
  return amount.toFixed(2)
}

/**
 * Главное правило тарифов в одном месте.
 *
 * Порядок проверок важен: сначала «оплачено и срок не вышел», потом grace
 * period, потом всё остальное. Благодаря этому неудачный автоплатёж не
 * выключает Pro мгновенно — три дня есть, чтобы починить карту.
 */
export function resolvePlanState(input: {
  /** `users.plan` — ручной/унаследованный тариф; подписка может его поднять. */
  manualPlan: PlanId
  subscription: SubscriptionSnapshot | null
  now?: Date
}): PlanState {
  const now = input.now ?? new Date()
  const { subscription } = input

  if (!subscription) {
    // Ручной Pro (подарок, админ, миграция) — это действующий Pro, а не «free»:
    // UI иначе писал бы «бесплатный тариф» человеку с открытыми функциями.
    const active = input.manualPlan === 'pro'
    return {
      plan: input.manualPlan,
      limits: PLAN_LIMITS[input.manualPlan],
      state: active ? 'active' : 'free',
      interval: null,
      periodEnd: null,
      graceUntil: null,
      cancelAtPeriodEnd: false,
    }
  }

  const graceUntil = subscription.graceUntil ?? graceDeadline(subscription.periodEnd)
  const paidUntil = subscription.periodEnd

  if (subscription.plan !== 'pro') {
    // Запись есть, но план не pro — так бывает после даунгрейда.
    return {
      plan: 'free',
      limits: PLAN_LIMITS.free,
      state: subscription.status === 'canceled' ? 'canceled' : 'expired',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: false,
    }
  }

  const stillPaid = now.getTime() < paidUntil.getTime()
  const inGrace = now.getTime() < graceUntil.getTime()

  // Явно истёкшая подписка не получает grace: grace — это только про
  // неудавшийся автоплатёж, а не про срок, который уже закрыли.
  if (subscription.status === 'expired') {
    return {
      plan: 'free',
      limits: PLAN_LIMITS.free,
      state: 'expired',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: false,
    }
  }

  // Пользователь отключил продление: Pro доживает оплаченный период, и UI
  // должен говорить именно «отменено», а не «оплата не прошла».
  if (subscription.status === 'canceled' && stillPaid) {
    return {
      plan: 'pro',
      limits: PLAN_LIMITS.pro,
      state: 'canceled',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: true,
    }
  }

  // Отменил продление и период закончился — grace не применяется: человек сам
  // отказался от подписки, «пробный доступ» здесь выглядел бы как ошибка биллинга.
  if (subscription.status === 'canceled' && !stillPaid) {
    return {
      plan: 'free',
      limits: PLAN_LIMITS.free,
      state: 'expired',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: false,
    }
  }

  if (subscription.status === 'active' && stillPaid) {
    return {
      plan: 'pro',
      limits: PLAN_LIMITS.pro,
      state: 'active',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: subscription.canceledAt !== null,
    }
  }

  // Оплаченный период истёк, но grace ещё идёт: Pro работает, продление не прошло.
  if (inGrace) {
    return {
      plan: 'pro',
      limits: PLAN_LIMITS.pro,
      state: 'grace',
      interval: subscription.interval,
      periodEnd: paidUntil,
      graceUntil,
      cancelAtPeriodEnd: subscription.canceledAt !== null,
    }
  }

  return {
    plan: 'free',
    limits: PLAN_LIMITS.free,
    state: 'expired',
    interval: subscription.interval,
    periodEnd: paidUntil,
    graceUntil,
    cancelAtPeriodEnd: false,
  }
}

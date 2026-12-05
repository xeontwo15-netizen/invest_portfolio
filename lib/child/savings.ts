/**
 * Копилка и учебный вклад.
 *
 * Оба механизма работают с теми же виртуальными деньгами демо-портфеля:
 * «положить в копилку» или «открыть вклад» уменьшает свободный баланс и
 * увеличивает соответствующую позицию. Так ребёнок видит одну картину:
 * деньги не появляются из воздуха, они перетекают между целями.
 *
 * Проценты по вкладу не хранятся: `Deposit` — это параметры, а итог считается
 * на лету (правило «доходность на лету» из README).
 */

import { Prisma } from '@prisma/client'

import { prisma } from '@/lib/prisma'

import {
  changeDemoBalance,
  DemoPortfolioError,
  ensureDemoPortfolio,
  upsertLearningAsset,
} from './portfolio'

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

// ---------------------------------------------------------------------------
// Копилка
// ---------------------------------------------------------------------------

export type PiggyBankView = {
  id: string
  goalName: string
  targetAmount: number
  currentAmount: number
  remaining: number
  percent: number
  deadline: string | null
  /** Сколько дней осталось до срока; null — срок не задан. */
  daysLeft: number | null
}

export type PiggyBankInput = {
  goalName: string
  targetAmount: number
  deadline?: Date | null
}

function toView(bank: {
  id: string
  goalName: string
  targetAmount: Prisma.Decimal
  currentAmount: Prisma.Decimal
  deadline: Date | null
}): PiggyBankView {
  const target = toNumber(bank.targetAmount)
  const current = toNumber(bank.currentAmount)
  const remaining = Math.max(0, round2(target - current))
  const daysLeft = bank.deadline
    ? Math.ceil((bank.deadline.getTime() - Date.now()) / 86_400_000)
    : null

  return {
    id: bank.id,
    goalName: bank.goalName,
    targetAmount: round2(target),
    currentAmount: round2(current),
    remaining,
    percent: target > 0 ? Math.min(100, round2((current / target) * 100)) : 0,
    deadline: bank.deadline ? bank.deadline.toISOString().slice(0, 10) : null,
    daysLeft,
  }
}

/** Активная копилка: последняя созданная цель. */
export async function getPiggyBank(childId: string): Promise<PiggyBankView | null> {
  const bank = await prisma.piggyBank.findFirst({
    where: { childId },
    orderBy: { createdAt: 'desc' },
  })
  return bank ? toView(bank) : null
}

export async function listPiggyBanks(childId: string): Promise<PiggyBankView[]> {
  const banks = await prisma.piggyBank.findMany({
    where: { childId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })
  return banks.map(toView)
}

/**
 * Создаёт новую цель. Старую не удаляем: ребёнок может вернуться к прошлой
 * копилке, а история целей — это часть обучения.
 */
export async function setPiggyGoal(childId: string, input: PiggyBankInput): Promise<PiggyBankView> {
  const active = await prisma.piggyBank.findFirst({
    where: { childId, goalName: input.goalName },
    orderBy: { createdAt: 'desc' },
  })

  if (active) {
    const updated = await prisma.piggyBank.update({
      where: { id: active.id },
      data: {
        targetAmount: decimal(input.targetAmount),
        deadline: input.deadline ?? active.deadline,
      },
    })
    return toView(updated)
  }

  const created = await prisma.piggyBank.create({
    data: {
      childId,
      goalName: input.goalName,
      targetAmount: decimal(input.targetAmount),
      deadline: input.deadline ?? null,
    },
  })
  return toView(created)
}

export type PiggyDepositResult = PiggyBankView & {
  balanceAfter: number
  wasCapped: boolean
}

/**
 * «Откладывает» деньги: перевод из свободного баланса в копилку.
 * Если сумма превышает остаток до цели — уменьшаем до нужного (ребёнок
 * не должен переплатить за велосипед из-за невнимательности) и сообщаем об этом.
 */
export async function addToPiggyBank(
  childId: string,
  amount: number,
): Promise<PiggyDepositResult> {
  const bank = await prisma.piggyBank.findFirst({
    where: { childId },
    orderBy: { createdAt: 'desc' },
  })
  if (!bank) throw new DemoPortfolioError('not_found', 'Сначала выберите цель копилки')

  const portfolio = await ensureDemoPortfolio(childId)
  const balance = toNumber(portfolio.balance)
  const target = toNumber(bank.targetAmount)
  const current = toNumber(bank.currentAmount)
  const remaining = Math.max(0, round2(target - current))

  if (remaining <= 0) {
    throw new DemoPortfolioError('invalid_quantity', 'Цель уже достигнута — придумайте новую')
  }

  const requested = round2(amount)
  const actual = Math.min(requested, remaining, round2(balance))
  if (actual <= 0) {
    throw new DemoPortfolioError('insufficient_funds', 'Не хватает виртуальных денег')
  }

  const updated = await prisma.$transaction(async (tx) => {
    await changeDemoBalance(tx, portfolio.id, -actual)
    await upsertLearningAsset(tx, portfolio.id, {
      type: 'piggy_bank',
      name: bank.goalName,
      amount: actual,
    })
    return tx.piggyBank.update({
      where: { id: bank.id },
      data: { currentAmount: decimal(round2(current + actual)) },
    })
  })

  const portfolioAfter = await prisma.demoPortfolio.findUniqueOrThrow({
    where: { id: portfolio.id },
  })

  return {
    ...toView(updated),
    balanceAfter: round2(toNumber(portfolioAfter.balance)),
    wasCapped: actual < requested,
  }
}

// ---------------------------------------------------------------------------
// Вклад: сложный процент
// ---------------------------------------------------------------------------

/** Допустимые ставки учебного вклада — ребёнку не нужно вводить своё число. */
export const DEPOSIT_RATES = [6, 8, 12, 16] as const
export const MIN_DEPOSIT = 100
export const MIN_TERM_MONTHS = 2

export type DepositCalcInput = {
  amount: number
  ratePercent: number
  termMonths: number
}

export type DepositCalc = {
  amount: number
  ratePercent: number
  termMonths: number
  /** Итог с капитализацией процентов каждый месяц. */
  finalAmount: number
  interest: number
  /** Рост в процентах за весь срок. */
  growthPercent: number
  /** Сколько будет через месяц, два… — для маленького графика. */
  monthly: Array<{ month: number; amount: number }>
}

export const DEPOSIT_LIMITS = {
  minAmount: MIN_DEPOSIT,
  maxAmount: 1_000_000,
  minTermMonths: MIN_TERM_MONTHS,
  maxTermMonths: 60,
  minRatePercent: 1,
  maxRatePercent: 30,
} as const

/**
 * Сложный процент с месячной капитализацией:
 * `A = P * (1 + r/12)^n`. Такой же расчёт ожидает ребёнок от «калькулятора».
 */
export function calculateDeposit(input: DepositCalcInput): DepositCalc {
  const { amount, ratePercent, termMonths } = input
  const monthlyRate = ratePercent / 100 / 12
  const monthly: Array<{ month: number; amount: number }> = []

  let value = amount
  for (let month = 1; month <= termMonths; month += 1) {
    value *= 1 + monthlyRate
    // Часто промежуточные значения, детский график — до 12 точек.
    if (termMonths <= 12 || month % Math.ceil(termMonths / 12) === 0 || month === termMonths) {
      monthly.push({ month, amount: round2(value) })
    }
  }

  const finalAmount = round2(value)
  const interest = round2(finalAmount - amount)

  return {
    amount: round2(amount),
    ratePercent,
    termMonths,
    finalAmount,
    interest,
    growthPercent: amount > 0 ? round2((interest / amount) * 100) : 0,
    monthly,
  }
}

export type DepositView = DepositCalc & {
  id: string
  openedAt: string
  /** Сколько месяцев уже прошло — ребёнок видит, «сколько набежало сейчас». */
  monthsPassed: number
  currentAmount: number
}

export function projectDeposit(deposit: {
  id: string
  amount: Prisma.Decimal
  ratePercent: Prisma.Decimal
  termMonths: number
  openedAt: Date
}): DepositView {
  const calc = calculateDeposit({
    amount: toNumber(deposit.amount),
    ratePercent: toNumber(deposit.ratePercent),
    termMonths: deposit.termMonths,
  })
  const monthsPassed = Math.max(
    0,
    Math.floor((Date.now() - deposit.openedAt.getTime()) / (30 * 86_400_000)),
  )
  const currentAmount =
    calc.monthly.find((point) => point.month === Math.min(monthsPassed, deposit.termMonths))
      ?.amount ?? calc.amount

  return {
    ...calc,
    id: deposit.id,
    openedAt: deposit.openedAt.toISOString().slice(0, 10),
    monthsPassed: Math.min(monthsPassed, deposit.termMonths),
    currentAmount,
  }
}

export async function listDeposits(childId: string): Promise<DepositView[]> {
  const deposits = await prisma.deposit.findMany({
    where: { childId },
    orderBy: { openedAt: 'desc' },
    take: 10,
  })
  return deposits.map(projectDeposit)
}

export type OpenDepositInput = {
  amount: number
  ratePercent: number
  termMonths: number
}

export async function openDeposit(
  childId: string,
  input: OpenDepositInput,
): Promise<{ deposit: DepositView; balanceAfter: number }> {
  const portfolio = await ensureDemoPortfolio(childId)
  const balance = toNumber(portfolio.balance)
  const amount = round2(input.amount)

  if (amount < DEPOSIT_LIMITS.minAmount) {
    throw new DemoPortfolioError('invalid_quantity', `Минимальная сумма вклада — ${MIN_DEPOSIT} ₽`)
  }
  if (amount > balance) {
    throw new DemoPortfolioError('insufficient_funds', 'Не хватает виртуальных денег на вклад')
  }

  const created = await prisma.$transaction(async (tx) => {
    await changeDemoBalance(tx, portfolio.id, -amount)
    await upsertLearningAsset(tx, portfolio.id, {
      type: 'deposit',
      name: `Вклад под ${input.ratePercent} %`,
      amount,
    })
    return tx.deposit.create({
      data: {
        childId,
        amount: decimal(amount),
        ratePercent: decimal(input.ratePercent),
        termMonths: input.termMonths,
      },
    })
  })

  const portfolioAfter = await prisma.demoPortfolio.findUniqueOrThrow({
    where: { id: portfolio.id },
  })

  return {
    deposit: projectDeposit(created),
    balanceAfter: round2(toNumber(portfolioAfter.balance)),
  }
}

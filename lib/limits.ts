import { ApiError } from '@/lib/api';
import { limitFor, limitMessage, type LimitKey } from '@/lib/plans';
import { prisma } from '@/lib/prisma';
import { getPlanState } from '@/lib/subscriptions';

/**
 * Проверка лимитов тарифа — единая точка для всех мест, где что-то создаётся.
 *
 * Почему не Edge-middleware: лимит считается по данным в PostgreSQL (сколько
 * портфелей, активов, подключений), а Prisma в middleware недоступна. Поэтому
 * проверка стоит в API-роутах и в серверных actions — до записи в БД.
 *
 * Ответ при превышении: 403 с кодом `LIMIT_EXCEEDED` и `details`, из которых
 * UI может нарисовать апгрейд-баннер, не парся текст ошибки.
 */

/** Поля details, которые получает клиент при 403 LIMIT_EXCEEDED. */
export type LimitViolation = {
  limitKey: LimitKey
  limit: number
  used: number
  plan: 'free' | 'pro'
  upgradeUrl: string
}

const UPGRADE_URL = '/dashboard/settings#tariff';

/**
 * Отдельный класс, а не «просто ApiError»: в тестах и в UI можно ловить именно
 * превышение лимита и не путать его с 403 «нет доступа к чужому портфелю».
 */
export class LimitExceededError extends ApiError {
  constructor(violation: LimitViolation, message: string) {
    super(403, 'LIMIT_EXCEEDED', message, violation);
    this.name = 'LimitExceededError';
  }
}

function exceed(key: LimitKey, limit: number, used: number, plan: 'free' | 'pro'): never {
  throw new LimitExceededError(
    {
      limitKey: key,
      limit,
      used,
      plan,
      upgradeUrl: UPGRADE_URL,
    },
    limitMessage(key, limit, plan),
  );
}

/**
 * Универсальная проверка: берём текущее значение и сравниваем с лимитом плана.
 * `used` передаётся готовым — это позволяет проверять лимит внутри транзакции
 * после подсчёта и не делать лишних запросов.
 */
export function enforceLimit(params: {
  key: LimitKey
  used: number
  plan: 'free' | 'pro'
  /** Сколько ещё единиц создаётся за раз (обычно 1). */
  adding?: number
}): void {
  const limit = limitFor(params.plan, params.key);
  if (limit === null) return;

  if (params.used + (params.adding ?? 1) > limit) {
    exceed(params.key, limit, params.used, params.plan);
  }
}

/** Мягкая проверка для UI: не бросает, а возвращает состояние лимита. */
export async function checkPortfolioLimit(userId: string): Promise<{
  used: number
  limit: number | null
  plan: 'free' | 'pro'
  allowed: boolean
}> {
  const [state, used] = await Promise.all([
    getPlanState(userId),
    prisma.portfolio.count({ where: { userId } }),
  ]);
  const limit = limitFor(state.plan, 'portfolios');

  return { used, limit, plan: state.plan, allowed: limit === null || used < limit };
}

export async function assertPortfolioLimit(userId: string): Promise<void> {
  const state = await getPlanState(userId);
  const used = await prisma.portfolio.count({ where: { userId } });
  enforceLimit({ key: 'portfolios', used, plan: state.plan });
}

/**
 * Активы считаются на весь аккаунт, а не на портфель: так лимит «до 20 активов»
 * нельзя обойти, создав второй портфель. Считаем только открытые — закрытая
 * позиция не занимает место, но история по ней остаётся.
 */
export async function assertAssetLimit(userId: string): Promise<void> {
  const state = await getPlanState(userId);
  const used = await prisma.asset.count({
    where: { status: 'open', portfolio: { userId } },
  });
  enforceLimit({ key: 'assets', used, plan: state.plan });
}

export async function assertBrokerLimit(userId: string): Promise<void> {
  const state = await getPlanState(userId);
  const used = await prisma.brokerConnection.count({ where: { userId } });
  enforceLimit({ key: 'brokerConnections', used, plan: state.plan });
}

/** Снимок всех лимитов для страницы настроек и апгрейд-баннеров. */
export async function limitsOverview(userId: string): Promise<{
  plan: 'free' | 'pro'
  state: string
  portfolios: { used: number; limit: number | null }
  assets: { used: number; limit: number | null }
  brokers: { used: number; limit: number | null }
}> {
  const [state, portfolios, assets, brokers] = await Promise.all([
    getPlanState(userId),
    prisma.portfolio.count({ where: { userId } }),
    prisma.asset.count({ where: { status: 'open', portfolio: { userId } } }),
    prisma.brokerConnection.count({ where: { userId } }),
  ]);

  return {
    plan: state.plan,
    state: state.state,
    portfolios: { used: portfolios, limit: limitFor(state.plan, 'portfolios') },
    assets: { used: assets, limit: limitFor(state.plan, 'assets') },
    brokers: { used: brokers, limit: limitFor(state.plan, 'brokerConnections') },
  };
}

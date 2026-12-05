import { prisma } from '@/lib/prisma';
import { AuthError, type SessionUser } from '@/lib/rbac';

/**
 * Проверки принадлежности на уровне данных.
 * middleware защищает роуты, но каждый API-хендлер обязан сам проверить,
 * что объект принадлежит текущему пользователю (IDOR).
 */

/**
 * Ребёнок не должен видеть реальные деньги родителя — ни в интерфейсе, ни
 * через API. Middleware отправляет его из /dashboard, а эта проверка закрывает
 * обход: прямой fetch к /api/assets с cookie ребёнка. Портфелей у ребёнка нет,
 * поэтому фильтр по userId и так вернул бы пусто; здесь мы отказываем явно,
 * чтобы ошибка была 403 «детский режим», а не пустой список.
 */
function assertNotChild(user: SessionUser): void {
  if (user.role === 'child') {
    throw new AuthError(403, 'Детский режим не имеет доступа к реальным данным портфеля');
  }
}

export async function assertPortfolioAccess(user: SessionUser, portfolioId: string) {
  assertNotChild(user);
  const portfolio = await prisma.portfolio.findFirst({
    where: {
      id: portfolioId,
      ...(user.role === 'admin' ? {} : { userId: user.id }),
    },
    select: { id: true, userId: true, name: true, baseCurrency: true },
  });
  if (!portfolio) throw new AuthError(403, 'Портфель недоступен');
  return portfolio;
}

export async function assertAssetAccess(user: SessionUser, assetId: string) {
  assertNotChild(user);
  const asset = await prisma.asset.findFirst({
    where: {
      id: assetId,
      ...(user.role === 'admin' ? {} : { portfolio: { userId: user.id } }),
    },
    select: {
      id: true,
      portfolioId: true,
      status: true,
      type: true,
      name: true,
      currency: true,
      quantity: true,
    },
  });
  if (!asset) throw new AuthError(403, 'Актив недоступен');
  return asset;
}

export async function assertCashflowAccess(user: SessionUser, cashflowId: string) {
  assertNotChild(user);
  const cashflow = await prisma.cashflow.findFirst({
    where: {
      id: cashflowId,
      ...(user.role === 'admin' ? {} : { asset: { portfolio: { userId: user.id } } }),
    },
    select: { id: true, assetId: true, status: true },
  });
  if (!cashflow) throw new AuthError(403, 'Денежный поток недоступен');
  return cashflow;
}

/** По умолчанию у пользователя один рабочий портфель (isDefault). */
export async function resolveDefaultPortfolioId(userId: string): Promise<string | null> {
  const portfolio =
    (await prisma.portfolio.findFirst({ where: { userId, isDefault: true }, select: { id: true } })) ??
    (await prisma.portfolio.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { id: true } }));
  return portfolio?.id ?? null;
}

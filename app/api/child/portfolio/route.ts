import { jsonOk, route } from '@/lib/api';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { getDemoPortfolio, DemoPortfolioError } from '@/lib/child/portfolio';
import { planForChild } from '@/lib/child/profile';
import { listPiggyBanks } from '@/lib/child/savings';

export const dynamic = 'force-dynamic';

/**
 * Демо-портфель ребёнка.
 *
 * GET — состояние виртуального портфеля: баланс, позиции по текущим ценам
 * (MOEX ISS или заглушка), прибыль/убыток, остаток демо-сделок и учебный
 * «магазин» с ценами. Реальные портфели родителя здесь не участвуют: роут
 * вообще не читает Asset/Valuation.
 *
 * Ребёнок видит только себя (`assertChildAccess(user, null)`), родитель может
 * посмотреть портфель своего ребёнка через `?childId=`.
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));

  try {
    const plan = await planForChild(childId);
    const portfolio = await getDemoPortfolio(childId, plan);
    const piggy = await listPiggyBanks(childId);

    return jsonOk({ portfolio, piggyBanks: piggy });
  } catch (error) {
    if (error instanceof DemoPortfolioError) {
      return jsonOk({ error: error.message, code: error.code }, { status: 422 });
    }
    throw error;
  }
});

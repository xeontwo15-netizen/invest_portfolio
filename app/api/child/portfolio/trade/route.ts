import { jsonOk, route } from '@/lib/api';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { enforceRateLimit } from '@/lib/security/guards';
import { executeDemoTrade, getDemoPortfolio, DemoPortfolioError } from '@/lib/child/portfolio';
import { planForChild } from '@/lib/child/profile';
import { childTradeSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Учебная сделка: POST { ticker, side, quantity }.
 *
 * Цену не принимаем от клиента — её берёт сервер (MOEX ISS либо заглушка).
 * Иначе ребёнок (или его любопытный друг) мог бы «купить» Сбербанк по рублю.
 *
 * Лимит сделок задаёт тариф родителя: free — 3 сделки, pro — без ограничений
 * (см. FREE_TRADE_LIMIT в lib/child/portfolio.ts).
 */

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit(req, 'child', user);

  const childId = await assertChildAccess(user, null);
  const body = childTradeSchema.parse(await req.json());
  const plan = await planForChild(childId);

  try {
    const result = await executeDemoTrade(childId, plan, body);

    await auditRequest(req, {
      userId: user.id,
      actorRole: user.role,
      action: 'child_demo_trade',
      metadata: {
        childId,
        ticker: body.ticker,
        side: body.side,
        quantity: body.quantity,
        price: result.price,
        total: result.total,
      },
    });

    const portfolio = await getDemoPortfolio(childId, plan);
    return jsonOk({ ...result, portfolio });
  } catch (error) {
    if (error instanceof DemoPortfolioError) {
      return jsonOk({ error: error.message, code: error.code }, { status: 422 });
    }
    throw error;
  }
});

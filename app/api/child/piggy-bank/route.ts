import { jsonOk, route } from '@/lib/api';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { enforceRateLimit } from '@/lib/security/guards';
import { DemoPortfolioError } from '@/lib/child/portfolio';
import { addToPiggyBank, listPiggyBanks, setPiggyGoal } from '@/lib/child/savings';
import { piggyBankGoalSchema, piggyDepositSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Копилка.
 *
 * GET   — цели и прогресс;
 * POST  — поставить/изменить цель { goalName, targetAmount, deadline? };
 * PATCH — «отложить» { amount }: сумма переводится с демо-баланса в копилку.
 *
 * Деньги только виртуальные: PATCH не выходит за баланс демо-портфеля, а
 * переполнение цели обрезается (см. addToPiggyBank).
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));

  return jsonOk({ childId, piggyBanks: await listPiggyBanks(childId) });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit(req, 'child', user);

  const childId = await assertChildAccess(user, null);
  const body = piggyBankGoalSchema.parse(await req.json());
  const piggyBank = await setPiggyGoal(childId, body);

  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'child_piggy_goal_set',
    metadata: { childId, goalName: body.goalName, targetAmount: body.targetAmount },
  });

  return jsonOk({ piggyBank });
});

export const PATCH = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit(req, 'child', user);

  const childId = await assertChildAccess(user, null);
  const { amount } = piggyDepositSchema.parse(await req.json());

  try {
    const piggyBank = await addToPiggyBank(childId, amount);

    await auditRequest(req, {
      userId: user.id,
      actorRole: user.role,
      action: 'child_piggy_deposit',
      metadata: {
        childId,
        amount,
        goalName: piggyBank.goalName,
        currentAmount: piggyBank.currentAmount,
        wasCapped: piggyBank.wasCapped,
      },
    });

    return jsonOk({ piggyBank });
  } catch (error) {
    if (error instanceof DemoPortfolioError) {
      return jsonOk({ error: error.message, code: error.code }, { status: 422 });
    }
    throw error;
  }
});

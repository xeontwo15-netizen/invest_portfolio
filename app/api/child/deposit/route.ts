import { jsonOk, route } from '@/lib/api';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { enforceRateLimit } from '@/lib/security/guards';
import { DemoPortfolioError } from '@/lib/child/portfolio';
import {
  DEPOSIT_LIMITS,
  DEPOSIT_RATES,
  calculateDeposit,
  listDeposits,
  openDeposit,
} from '@/lib/child/savings';
import { childDepositSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Учебный вклад.
 *
 * GET  — список открытых вкладов и подсказки для калькулятора (ставки и
 *        минимальные суммы приходят с сервера, чтобы клиент не выдумывал
 *        «выгодные» условия);
 * POST — калькулятор и открытие вклада: { amount, ratePercent, termMonths }.
 *
 * Сложный процент считает сервер (calculateDeposit), клиент показывает только
 * присланные числа. Деньги виртуальные, списываются с демо-баланса.
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));

  return jsonOk({
    childId,
    deposits: await listDeposits(childId),
    rates: DEPOSIT_RATES,
    limits: DEPOSIT_LIMITS,
    /** Пример «как считается»: 1000 ₽ под 8 % на 12 месяцев. */
    example: calculateDeposit({ amount: 1000, ratePercent: 8, termMonths: 12 }),
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit(req, 'child', user);

  const childId = await assertChildAccess(user, null);
  const body = childDepositSchema.parse(await req.json());

  if (!(DEPOSIT_RATES as readonly number[]).includes(body.ratePercent)) {
    return jsonOk(
      { error: `Ставка должна быть одной из: ${DEPOSIT_RATES.join(', ')} %`, code: 'invalid_rate' },
      { status: 422 },
    );
  }

  try {
    const result = await openDeposit(childId, body);

    await auditRequest(req, {
      userId: user.id,
      actorRole: user.role,
      action: 'child_deposit_opened',
      metadata: {
        childId,
        amount: body.amount,
        ratePercent: body.ratePercent,
        termMonths: body.termMonths,
        finalAmount: result.deposit.finalAmount,
      },
    });

    return jsonOk(result);
  } catch (error) {
    if (error instanceof DemoPortfolioError) {
      return jsonOk({ error: error.message, code: error.code }, { status: 422 });
    }
    throw error;
  }
});

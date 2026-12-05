import { jsonOk, route } from '@/lib/api';
import { enforceLimit } from '@/lib/limits';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
import { getPlanState } from '@/lib/subscriptions';
import { createPortfolioSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireUser();
  const items = await prisma.portfolio.findMany({
    where: user.role === 'admin' ? {} : { userId: user.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: { _count: { select: { assets: true } } },
  });
  return jsonOk({ items });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createPortfolioSchema.parse(await req.json());

  // Тариф проверяем внутри транзакции: иначе два одновременных запроса
  // оба увидят «1 из 1» и создадут два портфеля.
  const plan = await getPlanState(user.id);

  const created = await prisma.$transaction(async (tx) => {
    const used = await tx.portfolio.count({ where: { userId: user.id } });
    enforceLimit({ key: 'portfolios', used, plan: plan.plan });

    if (body.isDefault) {
      await tx.portfolio.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    }
    return tx.portfolio.create({
      data: {
        userId: user.id,
        name: body.name,
        baseCurrency: body.baseCurrency,
        isDefault: body.isDefault ?? false,
      },
    });
  });

  return jsonOk(created, { status: 201 });
});

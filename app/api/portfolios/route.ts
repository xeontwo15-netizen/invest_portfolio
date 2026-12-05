import { jsonOk, route } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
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

  const created = await prisma.$transaction(async (tx) => {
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

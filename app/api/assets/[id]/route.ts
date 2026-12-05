import { jsonOk, route } from '@/lib/api';
import { assertAssetAccess } from '@/lib/access';
import { getAssetMetrics } from '@/lib/portfolio-metrics';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
import { closeAssetSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const asset = await assertAssetAccess(user, ctx.params.id);
  const metrics = await getAssetMetrics(asset.id);
  return jsonOk({ asset, metrics });
});

/**
 * PATCH — закрытие позиции. Никакого DELETE: история оценок и денежных потоков
 * должна сохраняться (см. onDelete: Restrict в schema.prisma).
 */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const user = await requireRole(['parent', 'admin']);
  await assertAssetAccess(user, ctx.params.id);

  const body = closeAssetSchema.parse(await req.json().catch(() => ({})));

  const updated = await prisma.asset.update({
    where: { id: ctx.params.id },
    data: {
      status: 'closed',
      closedAt: body.closedAt ?? new Date(),
      // quantity остаётся исторической; доходность считается по Valuation.
    },
  });

  return jsonOk(updated);
});

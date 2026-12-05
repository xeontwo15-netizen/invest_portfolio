import { jsonOk, parsePagination, route } from '@/lib/api';
import { assertAssetAccess } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
import { createValuationSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export const GET = route(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  await assertAssetAccess(user, ctx.params.id);

  const { limit, skip, page } = parsePagination(new URL(req.url));
  const [items, total] = await Promise.all([
    prisma.valuation.findMany({
      where: { assetId: ctx.params.id },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.valuation.count({ where: { assetId: ctx.params.id } }),
  ]);

  return jsonOk({ items, page, limit, total });
});

/**
 * Добавление оценки. Текущая цена нигде не денормализуется: «сейчас» — это
 * самая свежая Valuation. Уникальность (assetId, date, source) делает импорт
 * брокерских отчётов идемпотентным.
 */
export const POST = route(async (req: Request, ctx: Ctx) => {
  const user = await requireRole(['parent', 'admin']);
  const asset = await assertAssetAccess(user, ctx.params.id);
  const body = createValuationSchema.parse(await req.json());

  const valuation = await prisma.valuation.upsert({
    where: {
      assetId_date_source: {
        assetId: asset.id,
        date: body.date,
        source: body.source,
      },
    },
    create: {
      assetId: asset.id,
      date: body.date,
      price: body.price,
      value: body.value,
      currency: body.currency ?? asset.currency,
      source: body.source,
      commission: body.commission ?? '0',
      exchangeCommission: body.exchangeCommission ?? '0',
    },
    update: {
      price: body.price,
      value: body.value,
      currency: body.currency ?? asset.currency,
      commission: body.commission ?? '0',
      exchangeCommission: body.exchangeCommission ?? '0',
    },
  });

  return jsonOk(valuation, { status: 201 });
});

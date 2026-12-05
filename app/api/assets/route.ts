import type { Prisma } from '@prisma/client';

import { jsonOk, parsePagination, route } from '@/lib/api';
import { assertAssetLimit } from '@/lib/limits';
import { assertPortfolioAccess } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
import { assetStatusSchema, assetTypeSchema, createAssetSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const { page, limit, skip } = parsePagination(url);

  const portfolioId = url.searchParams.get('portfolioId');
  if (portfolioId) await assertPortfolioAccess(user, portfolioId);

  const statusRaw = url.searchParams.get('status');
  const typeRaw = url.searchParams.get('type');

  const where: Prisma.AssetWhereInput = {
    ...(portfolioId ? { portfolioId } : {}),
    ...(user.role === 'admin' ? {} : { portfolio: { userId: user.id } }),
    ...(statusRaw ? { status: assetStatusSchema.parse(statusRaw) } : {}),
    ...(typeRaw ? { type: assetTypeSchema.parse(typeRaw) } : {}),
    ...(url.searchParams.get('q')
      ? {
          OR: [
            { name: { contains: url.searchParams.get('q')!, mode: 'insensitive' } },
            { ticker: { contains: url.searchParams.get('q')!, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      orderBy: [{ openedAt: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.asset.count({ where }),
  ]);

  return jsonOk({ items, page, limit, total });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createAssetSchema.parse(await req.json());

  await assertPortfolioAccess(user, body.portfolioId);
  // Лимит активов считаем на аккаунт целиком: иначе он обходится вторым портфелем.
  await assertAssetLimit(user.id);

  const asset = await prisma.asset.create({
    data: {
      portfolioId: body.portfolioId,
      type: body.type,
      subtype: body.subtype,
      name: body.name,
      ticker: body.ticker,
      currency: body.currency,
      quantity: body.quantity,
      unit: body.unit,
      openedAt: body.openedAt,
      status: 'open',
      metadata: body.metadata as Prisma.InputJsonValue,
    },
  });

  // Цена НЕ пишется в Asset — первая оценка идёт отдельным POST /valuations.
  return jsonOk(asset, { status: 201 });
});

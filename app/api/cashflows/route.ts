import type { Prisma } from '@prisma/client';

import { jsonOk, parsePagination, route } from '@/lib/api';
import { assertAssetAccess } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { requireRole, requireUser } from '@/lib/rbac';
import { cashflowStatusSchema, createCashflowSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const { page, limit, skip } = parsePagination(url);

  const assetId = url.searchParams.get('assetId');
  if (assetId) await assertAssetAccess(user, assetId);

  const statusRaw = url.searchParams.get('status');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  const where: Prisma.CashflowWhereInput = {
    ...(assetId ? { assetId } : {}),
    ...(user.role === 'admin' ? {} : { asset: { portfolio: { userId: user.id } } }),
    ...(statusRaw ? { status: cashflowStatusSchema.parse(statusRaw) } : {}),
    ...(from || to
      ? {
          dateExpected: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.cashflow.findMany({ where, orderBy: [{ dateExpected: 'desc' }], skip, take: limit }),
    prisma.cashflow.count({ where }),
  ]);

  return jsonOk({ items, page, limit, total });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createCashflowSchema.parse(await req.json());
  const asset = await assertAssetAccess(user, body.assetId);

  const cashflow = await prisma.cashflow.create({
    data: {
      assetId: asset.id,
      type: body.type,
      amount: body.amount,
      currency: body.currency ?? asset.currency,
      dateExpected: body.dateExpected,
      dateActual: body.dateActual,
      status: body.status,
      recurrence: body.recurrence,
      note: body.note,
    },
  });

  return jsonOk(cashflow, { status: 201 });
});

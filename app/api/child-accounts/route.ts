import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';

import { jsonError, jsonOk, route } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/rbac';
import { createChildAccountSchema } from '@/lib/validation';

/**
 * Детские аккаунты: список и создание.
 *
 * Только parent/admin. Ребёнок получает роль `child` и parentId — это и есть
 * единственная дверь в детский контур: доступ проверяет middleware по роли, а
 * серверные экраны — через assertChildAccess.
 *
 * Пароль хешируется bcrypt (10 раундов) и наружу не возвращается никогда.
 * Платная подписка не проверяется: тариф в MVP бесплатный, точки биллинга —
 * когда появится ЮKassa (см. docs/roadmap.md).
 */

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireRole(['parent', 'admin']);

  const children = await prisma.user.findMany({
    where: user.role === 'admin' ? { role: 'child' } : { role: 'child', parentId: user.id },
    select: { id: true, name: true, email: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });

  return jsonOk({ items: children });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createChildAccountSchema.parse(await req.json());

  const email = body.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return jsonError(409, 'email_taken', 'Этот email уже используется');

  const passwordHash = await bcrypt.hash(body.password, 10);

  const child = await prisma.user.create({
    data: {
      email,
      name: body.name.trim(),
      passwordHash,
      role: 'child',
      parentId: user.id,
    },
    select: { id: true, name: true, email: true, createdAt: true },
  });

  revalidatePath('/dashboard/settings');
  return jsonOk({ item: child }, { status: 201 });
});

export const DELETE = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return jsonError(422, 'validation_error', 'Не передан id детского аккаунта');

  const child = await prisma.user.findFirst({
    where: user.role === 'admin' ? { id, role: 'child' } : { id, role: 'child', parentId: user.id },
    select: { id: true },
  });
  if (!child) return jsonError(404, 'not_found', 'Детский аккаунт не найден');

  // Отвязываем, а не удаляем: у ребёнка может быть своя история, и удаление
  // пользователя каскадом снесло бы её. Родитель просто теряет доступ.
  await prisma.user.update({ where: { id: child.id }, data: { parentId: null } });
  revalidatePath('/dashboard/settings');
  return jsonOk({ unlinked: child.id });
});

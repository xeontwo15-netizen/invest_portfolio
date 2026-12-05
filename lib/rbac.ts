import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { AppRole } from '@/lib/constants';

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: AppRole;
  parentId: string | null;
};

/** Ошибка доступа для route handlers: 401 — нет сессии, 403 — нет прав. */
export class AuthError extends Error {
  constructor(
    readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user?.id) return null;
  return {
    id: user.id,
    email: user.email ?? '',
    name: user.name ?? null,
    role: (user.role as AppRole | undefined) ?? 'parent',
    parentId: user.parentId ?? null,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError(401, 'Требуется авторизация');
  return user;
}

export function hasRole(user: SessionUser, roles: readonly AppRole[]): boolean {
  return roles.includes(user.role);
}

export async function requireRole(roles: readonly AppRole[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasRole(user, roles)) throw new AuthError(403, 'Недостаточно прав');
  return user;
}

/**
 * Правило детского режима:
 *   - role=child → видит только себя;
 *   - role=parent → может открыть контур только СВОЕГО ребёнка;
 *   - role=admin → видит любого.
 * childId === null означает «свой собственный контур».
 */
export async function assertChildAccess(actor: SessionUser, childId: string | null): Promise<string> {
  if (actor.role === 'admin') {
    return childId ?? actor.id;
  }

  if (actor.role === 'child') {
    if (childId && childId !== actor.id) throw new AuthError(403, 'Ребёнок видит только свой портфель');
    return actor.id;
  }

  // parent
  const targetId = childId ?? (await firstChildId(actor.id));
  if (!targetId) throw new AuthError(403, 'К аккаунту не привязан ни один ребёнок');

  const child = await prisma.user.findFirst({
    where: { id: targetId, parentId: actor.id, role: 'child' },
    select: { id: true },
  });
  if (!child) throw new AuthError(403, 'Этот аккаунт не является вашим ребёнком');
  return child.id;
}

async function firstChildId(parentId: string): Promise<string | null> {
  const child = await prisma.user.findFirst({
    where: { parentId, role: 'child' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return child?.id ?? null;
}

/** Серверные страницы: не бросаем AuthError, а уводим на логин. */
export async function requirePageUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return user;
}

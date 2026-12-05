import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';

import { jsonError, jsonOk, route } from '@/lib/api';
import { pointsFor } from '@/lib/child/progress';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/rbac';
import { auditRequest, clientIp, userAgentOf } from '@/lib/security/audit';
import { documentVersion } from '@/lib/legal/documents';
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
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      // Прогресс обучения — то, что родитель имеет право видеть: пройденные
      // уровни курсов, баллы и бейджи. Никаких сумм и активов здесь нет:
      // course_progress знает только оценки квиза.
      childProgress: {
        select: {
          courseId: true,
          levelId: true,
          score: true,
          total: true,
          badge: true,
          completedAt: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  return jsonOk({
    items: children.map(({ childProgress, ...child }) => ({
      ...child,
      progress: {
        lessons: childProgress.filter((item) => item.completedAt !== null).length,
        points: childProgress.reduce((sum, item) => sum + pointsFor(item.score, item.total), 0),
        badges: childProgress.filter((item) => item.completedAt !== null && item.score === item.total).length,
        lastActivityAt: childProgress[0]?.updatedAt ?? null,
        lessonsDetail: childProgress.map((item) => ({
          courseId: item.courseId,
          levelId: item.levelId,
          score: item.score,
          total: item.total,
          badge: item.badge,
          updatedAt: item.updatedAt,
        })),
      },
    })),
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createChildAccountSchema.parse(await req.json());

  const email = body.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return jsonError(409, 'email_taken', 'Этот email уже используется');

  const passwordHash = await bcrypt.hash(body.password, 10);
  const ageGroup = body.childAge <= 9 ? 'age_6_9' : body.childAge <= 13 ? 'age_10_13' : 'age_14_17';
  const consentVersion = documentVersion('parental-consent');

  const child = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        name: body.name.trim(),
        passwordHash,
        role: 'child',
        parentId: user.id,
      },
      select: { id: true, name: true, email: true, createdAt: true },
    });

    // Профиль создаём отдельно: в нём parentId (кто дал согласие) и childId
    // (на кого оно дано) — две разные связи с User, через вложенную запись
    // легко перепутать стороны.
    await tx.childProfile.create({
      data: {
        parentId: user.id,
        childId: created.id,
        displayName: created.name ?? body.name.trim(),
        ageGroup,
        consentGivenByParent: true,
        consentVersion,
        consentAt: new Date(),
      },
    });

    // Согласие пишется в той же транзакции, что и аккаунт: либо есть и ребёнок,
    // и доказательство согласия, либо нет ничего. Идентификатор ребёнка
    // проставляем сразу — журнал отвечает на вопрос «на кого дано согласие».
    await tx.auditLog.create({
      data: {
        userId: user.id,
        actorRole: user.role,
        action: 'consent_recorded',
        consentType: 'parental_child',
        documentVersion: consentVersion,
        subjectUserId: created.id,
        ip: clientIp(req),
        userAgent: userAgentOf(req),
        metadata: { childAge: body.childAge, ageGroup, source: 'child_accounts' },
      },
    });

    return created;
  });

  // Создание детского аккаунта — юридически значимое действие: родитель
  // подтверждает, что даёт ребёнку доступ к сервису со своего согласия.
  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'child_account_created',
    metadata: { childId: child.id, childEmail: child.email, ageGroup },
  });

  revalidatePath('/dashboard/settings');
  return jsonOk({ item: child, consent: { version: consentVersion, type: 'parental_child' } }, { status: 201 });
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

  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'child_account_unlinked',
    metadata: { childId: child.id },
  });
  revalidatePath('/dashboard/settings');
  return jsonOk({ unlinked: child.id });
});

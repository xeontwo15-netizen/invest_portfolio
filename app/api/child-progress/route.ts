import { prisma } from '@/lib/prisma';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { jsonOk, route } from '@/lib/api';
import { auditRequest } from '@/lib/security/audit';
import { childProgressQuerySchema, childProgressSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Прогресс обучения ребёнка.
 *
 * GET  — свой прогресс (child) или прогресс конкретного ребёнка (parent/admin,
 *        только для привязанных детей: проверка в assertChildAccess).
 * POST — ребёнок записывает результат урока. Родитель видит звёзды и число
 *        попыток; никаких реальных сумм здесь нет и появиться не может —
 *        таблица ChildProgress знает только lessonId/stars/attempts.
 *
 * Запись идемпотентна по (childId, lessonId): повторное прохождение увеличивает
 * `attempts`, а `stars` остаётся максимумом — ребёнок не может «ухудшить»
 * результат случайным промахом и не может накрутить звёзды выше 3 (см. схему).
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const { childId } = childProgressQuerySchema.parse({
    childId: url.searchParams.get('childId') ?? undefined,
  });

  // Ребёнок видит только себя: передача чужого childId ничего не изменит.
  const targetId = await assertChildAccess(user, childId ?? null);

  const items = await prisma.childProgress.findMany({
    where: { childId: targetId },
    orderBy: { updatedAt: 'desc' },
    select: { lessonId: true, stars: true, attempts: true, completed: true, updatedAt: true },
  });

  return jsonOk({
    childId: targetId,
    lessons: items,
    totals: {
      lessons: items.filter((item) => item.completed).length,
      stars: items.reduce((sum, item) => sum + item.stars, 0),
    },
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();

  // Записывать прогресс может сам ребёнок; родитель — только в рамках
  // собственного ребёнка (например, при демонстрации на планшете).
  const targetId = await assertChildAccess(user, null);
  const body = childProgressSchema.parse(await req.json());

  if (body.correct > body.total) {
    // Не доверяем «2 из 1»: такие данные показываются родителю.
    return jsonOk({ error: 'correct не может быть больше total' }, { status: 422 });
  }

  const previous = await prisma.childProgress.findUnique({
    where: { childId_lessonId: { childId: targetId, lessonId: body.lessonId } },
    select: { stars: true, attempts: true },
  });

  const record = await prisma.childProgress.upsert({
    where: { childId_lessonId: { childId: targetId, lessonId: body.lessonId } },
    create: {
      childId: targetId,
      lessonId: body.lessonId,
      stars: body.stars,
      attempts: 1,
      completed: true,
    },
    update: {
      // Максимум, а не последнее значение: прогресс не должен откатываться.
      stars: Math.max(previous?.stars ?? 0, body.stars),
      attempts: (previous?.attempts ?? 0) + 1,
      completed: true,
    },
    select: { lessonId: true, stars: true, attempts: true, completed: true, updatedAt: true },
  });

  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'child_progress_recorded',
    metadata: {
      childId: targetId,
      lessonId: body.lessonId,
      stars: body.stars,
      correct: body.correct,
      total: body.total,
    },
  });

  return jsonOk(record);
});

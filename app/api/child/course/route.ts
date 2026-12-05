import { jsonOk, route } from '@/lib/api';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { enforceRateLimit } from '@/lib/security/guards';
import { canAccessCourse, findCourse } from '@/lib/child/courses';
import { CourseError, submitLevel } from '@/lib/child/grading';
import { levelContent, loadLearningView } from '@/lib/child/learning';
import { getChildProfile, planForChild } from '@/lib/child/profile';
import { courseAnswerSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Курсы детского режима.
 *
 * GET ?courseId=&levelId= — карточки и вопросы уровня (без правильных ответов)
 * GET без параметров      — список курсов с прогрессом и блокировками
 * POST                    — ответы на квиз; проверка и запись прогресса
 *
 * Правильные ответы и объяснения живут только на сервере: до отправки клиент
 * их не получает, после — получает разбор целиком.
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));

  const courseId = url.searchParams.get('courseId');
  const levelId = url.searchParams.get('levelId');
  const profile = await getChildProfile(childId);
  const plan = await planForChild(childId);

  if (!courseId) {
    const view = await loadLearningView(childId, profile?.ageGroup ?? 'age_10_13');
    return jsonOk(view);
  }

  const course = findCourse(courseId);
  if (!course) {
    return jsonOk({ error: 'Курс не найден', code: 'not_found' }, { status: 404 });
  }

  if (!canAccessCourse(course.id, plan)) {
    return jsonOk(
      { error: 'Курс доступен на тарифе Pro', code: 'locked' },
      { status: 403 },
    );
  }

  if (!levelId) {
    return jsonOk({
      course: { id: course.id, title: course.title, emoji: course.emoji },
      levels: course.levels.map((level, index) => ({ id: level.id, title: level.title, number: index + 1 })),
    });
  }

  const content = levelContent(course, levelId);
  if (!content) {
    return jsonOk({ error: 'Уровень не найден', code: 'not_found' }, { status: 404 });
  }

  return jsonOk(content);
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit(req, 'child', user);

  const childId = await assertChildAccess(user, null);
  const body = courseAnswerSchema.parse(await req.json());

  try {
    const result = await submitLevel(childId, body);
    return jsonOk(result);
  } catch (error) {
    if (error instanceof CourseError) {
      const status = error.code === 'locked' ? 403 : error.code === 'not_found' ? 404 : 422;
      return jsonOk({ error: error.message, code: error.code }, { status });
    }
    throw error;
  }
});

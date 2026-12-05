import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { CourseQuiz } from '@/components/screens/CourseQuiz';
import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Mascot } from '@/components/ui/Mascot';
import { canAccessCourse, findCourse } from '@/lib/child/courses';
import { levelContent } from '@/lib/child/learning';
import { planForChild } from '@/lib/child/profile';
import { prisma } from '@/lib/prisma';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import styles from './page.module.css';

/**
 * Уровень курса: карточки → квиз → комментарий маскота.
 *
 * Проверки на сервере, в порядке «дорогое — последним»:
 *   1) это ребёнок и у него есть привязка к родителю;
 *   2) курс существует и доступен по тарифу;
 *   3) предыдущий уровень пройден (или уровень первый).
 * Правильные ответы в разметку не попадают — их знает только сервер.
 */

export const dynamic = 'force-dynamic';

type Params = { courseId: string; levelId: string };

export default async function ChildLevelPage({ params }: { params: Params }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let childId: string;
  try {
    childId = await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

  const course = findCourse(params.courseId);
  if (!course) notFound();

  const content = levelContent(course, params.levelId);
  if (!content) notFound();

  const plan = await planForChild(childId);
  const planAllows = canAccessCourse(course.id, plan);

  const levelIndex = course.levels.findIndex((level) => level.id === params.levelId);
  const previousLevel = levelIndex > 0 ? course.levels[levelIndex - 1] : null;
  const previousProgress = previousLevel
    ? await prisma.courseProgress.findUnique({
        where: {
          childId_courseId_levelId: {
            childId,
            courseId: course.id,
            levelId: previousLevel.id,
          },
        },
        select: { completedAt: true },
      })
    : null;
  const needsPrevious = previousLevel !== null && previousProgress?.completedAt == null;

  const own = await prisma.courseProgress.findUnique({
    where: {
      childId_courseId_levelId: { childId, courseId: course.id, levelId: params.levelId },
    },
    select: { score: true, total: true },
  });

  const blocked = !planAllows || needsPrevious;

  return (
    <div className={styles.page}>
      <Link href="/child" className={styles.back}>
        ← Все курсы
      </Link>

      <header className={styles.head}>
        <h1 className={styles.title}>
          <span aria-hidden>{content.course.emoji}</span> {content.course.title}
        </h1>
        <p className={styles.subtitle}>
          Уровень {content.level.number}: {content.level.title}
        </p>
        <div className={styles.badges}>
          <Badge tone="neutral" variant="soft" size="sm">
            Для {content.quiz.length} вопросов
          </Badge>
          {own ? (
            <Badge tone="success" variant="soft" size="sm">
              Лучший результат: {own.score}/{own.total}
            </Badge>
          ) : null}
        </div>
      </header>

      {blocked ? (
        <Card variant="elevated">
          <CardBody>
            <EmptyState
              mascot="waiting"
              title={planAllows ? 'Сначала предыдущий уровень' : 'Этот курс — на тарифе «Семейный»'}
              description={
                planAllows
                  ? 'Пройди предыдущий уровень — и этот откроется сам.'
                  : 'На бесплатном тарифе доступен вводный курс «Что такое акция». Попроси взрослого открыть все курсы.'
              }
              action={
                <Link href="/child" className={styles.linkButton}>
                  Вернуться к курсам
                </Link>
              }
            />
          </CardBody>
        </Card>
      ) : (
        <>
          <div className={styles.cards}>
            {content.cards.map((card) => (
              <Card key={card.title} variant="elevated">
                <CardHeader title={card.title} />
                <CardBody>
                  <p className={styles.cardText}>{card.text}</p>
                </CardBody>
              </Card>
            ))}
          </div>

          <Card variant="elevated" className={styles.quizCard}>
            <CardHeader
              title="Проверь себя"
              subtitle="Четыре варианта, один правильный. После проверки Мия объяснит ответ."
              action={<Mascot pose="explain" size={56} decorative />}
            />
            <CardBody>
              <CourseQuiz
                courseId={course.id}
                levelId={params.levelId}
                questions={content.quiz}
                bestScore={own?.score ?? null}
              />
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}

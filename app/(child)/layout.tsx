import { redirect } from 'next/navigation';
import Link from 'next/link';

import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { COURSES } from '@/lib/child/courses';
import { summarize } from '@/lib/child/progress';
import { prisma } from '@/lib/prisma';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import styles from './layout.module.css';

export const dynamic = 'force-dynamic';

/**
 * Детский контур: только «игрушечный» портфель, курсы и копилка.
 *
 * Привязка родитель → ребёнок проверяется здесь по БД (в middleware нет Prisma).
 * Прогресс «пути инвестора» читается из course_progress, а не из вёрстки:
 * ребёнок видит, сколько уровней реально пройдено.
 *
 * Тема game прибита на поддерево через data-theme: CSS-переменные каскадом
 * перекрывают выбор next-themes, и ребёнок не может «выпасть» из игровой темы
 * переключателем из взрослого контура (переключателя здесь просто нет).
 */
export default async function ChildLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let childId: string;
  try {
    childId = await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

  const rows = await prisma.courseProgress.findMany({
    where: { childId },
    select: { courseId: true, levelId: true, score: true, total: true, completedAt: true },
  });
  const progress = summarize(rows);
  const totalLevels = COURSES.reduce((sum, course) => sum + course.levels.length, 0);

  return (
    <div data-theme="game" className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>
            <Mascot pose="hello" size={40} />
            <span>
              <span className={styles.brandTitle}>Мой портфель</span>
              <span className={styles.brandSubtitle}>детский режим</span>
            </span>
          </span>

          <nav aria-label="Детский режим" className={styles.nav}>
            <Link href="/child" className={styles.navLink}>
              Портфель
            </Link>
            <Link href="/child#courses" className={styles.navLink}>
              Курсы
            </Link>
            <Link href="/child/goals" className={styles.navLink}>
              Копилка
            </Link>
          </nav>
        </div>

        <div className={styles.progress}>
          <ProgressBar
            value={progress.completedLevels}
            max={Math.max(1, totalLevels)}
            tone="accent"
            size="md"
            label="Путь инвестора"
            valueLabel={`${progress.completedLevels} из ${totalLevels} уровней`}
          />
          <p className={styles.notice}>
            Здесь учатся на игрушечных деньгах. Настоящие счета доступны только взрослым.
          </p>
        </div>
      </header>

      <main className={styles.main}>{children}</main>

      {/* Маскот-гид в углу: постоянный персонаж, а не украшение первого экрана. */}
      <div className={styles.mascotCorner} aria-hidden>
        <Mascot pose="explain" size={120} />
      </div>
    </div>
  );
}

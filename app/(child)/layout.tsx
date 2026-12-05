import { redirect } from 'next/navigation';
import Link from 'next/link';

import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import styles from './layout.module.css';

export const dynamic = 'force-dynamic';

/**
 * Прогресс «пути инвестора». Пока квизов нет — витринное значение, чтобы
 * ребёнок видел, что путь конечен. Когда появится квиз-движок (M3), значение
 * придёт из БД; компонент и разметка при этом не меняются.
 */
const DEMO_PROGRESS = { value: 2, max: 5 };

/**
 * Детский контур: только просмотр «игрушечного» портфеля.
 * Привязка родитель → ребёнок проверяется здесь по БД (в middleware нет Prisma).
 *
 * Тема game прибита на поддерево через data-theme: CSS-переменные каскадом
 * перекрывают выбор next-themes, и ребёнок не может «выпасть» из игровой темы
 * переключателем из взрослого контура (переключателя здесь просто нет).
 */
export default async function ChildLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  try {
    await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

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
            <Link href="/child/goals" className={styles.navLink}>
              Цели
            </Link>
          </nav>
        </div>

        <div className={styles.progress}>
          <ProgressBar
            value={DEMO_PROGRESS.value}
            max={DEMO_PROGRESS.max}
            tone="accent"
            size="md"
            label="Путь инвестора"
            valueLabel={`${DEMO_PROGRESS.value} из ${DEMO_PROGRESS.max} шагов`}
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

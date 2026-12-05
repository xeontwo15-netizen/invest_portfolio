import { redirect } from 'next/navigation';

import { Header } from '@/components/layout/Header';
import { Sidebar } from '@/components/layout/Sidebar';
import { prisma } from '@/lib/prisma';
import { requirePageUser } from '@/lib/rbac';

import styles from './layout.module.css';

export const dynamic = 'force-dynamic';

/**
 * Данные шапки: название портфеля, детский аккаунт, последняя синхронизация.
 *
 * Всё в try/catch: если база недоступна, оболочка обязана отрисоваться
 * (пустой портфель и «ручное обновление») — падать должна страница, а не
 * навигация. Тяжёлых агрегатов здесь нет: три запроса с limit 1.
 */
async function loadShellFacts(userId: string) {
  try {
    const [portfolio, child, connection] = await Promise.all([
      prisma.portfolio.findFirst({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, name: true },
      }),
      prisma.user.findFirst({
        where: { parentId: userId, role: 'child' },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.brokerConnection.findFirst({
        where: { userId, lastSyncedAt: { not: null } },
        orderBy: { lastSyncedAt: 'desc' },
        select: { lastSyncedAt: true },
      }),
    ]);

    return {
      portfolioName: portfolio?.name,
      childHref: child ? '/child' : undefined,
      syncedAt: connection?.lastSyncedAt?.toISOString() ?? null,
    };
  } catch {
    return { portfolioName: undefined, childHref: undefined, syncedAt: null };
  }
}

/**
 * Взрослый контур. Двойная защита:
 *   1) middleware.ts — JWT + роль;
 *   2) здесь — серверная проверка сессии (защита от ошибки в matcher).
 * child сюда не попадает: middleware уже увёл его на /child.
 *
 * Раскладка: слева постоянный сайдбар (≥1024 px), справа шапка + контент.
 * Ниже 1024 px сайдбар уезжает в Sheet, кнопку открывает Header.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  if (user.role === 'child') redirect('/child');

  const facts = await loadShellFacts(user.id);

  return (
    <div className={styles.shell}>
      <Sidebar user={{ email: user.email, role: user.role }} childHref={facts.childHref} />

      <div className={styles.work}>
        <Header
          portfolioName={facts.portfolioName}
          syncedAt={facts.syncedAt}
          user={{ email: user.email, role: user.role }}
          childHref={facts.childHref}
        />
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}

import { redirect } from 'next/navigation';

import { requirePageUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

/**
 * Взрослый контур. Двойная защита:
 *   1) middleware.ts — JWT + роль;
 *   2) здесь — серверная проверка сессии (защита от ошибки в matcher).
 * child сюда не попадает: middleware уже увёл его на /child.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  if (user.role === 'child') redirect('/child');

  return (
    <div>
      <header>
        <nav aria-label="Основная навигация">
          <a href="/dashboard">Обзор</a> · <a href="/dashboard/portfolios">Портфели</a> ·{' '}
          <a href="/dashboard/assets">Активы</a> · <a href="/dashboard/cashflows">Доходы</a>
        </nav>
        <p className="muted">
          {user.email} · роль: {user.role}
        </p>
        <hr />
      </header>
      <main>{children}</main>
    </div>
  );
}

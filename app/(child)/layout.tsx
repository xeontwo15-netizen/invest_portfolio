import { redirect } from 'next/navigation';

import { assertChildAccess, getSessionUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

/**
 * Детский контур: только просмотр «игрушечного» портфеля.
 * Привязка родитель → ребёнок проверяется здесь по БД (в middleware нет Prisma).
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
    <div>
      <header>
        <nav aria-label="Детский режим">
          <a href="/child">Мой портфель</a> · <a href="/child/goals">Цели</a>
        </nav>
        <p className="muted">Детский режим · реальные деньги и вывод средств недоступны</p>
        <hr />
      </header>
      <main>{children}</main>
    </div>
  );
}

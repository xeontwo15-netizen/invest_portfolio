import { redirect } from 'next/navigation';
import Link from 'next/link';

import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { requirePageUser } from '@/lib/rbac';
import { APP_NAME } from '@/lib/constants';
import styles from './layout.module.css';

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/dashboard', label: 'Обзор' },
  { href: '/dashboard/portfolios', label: 'Портфели' },
  { href: '/dashboard/assets', label: 'Активы' },
  { href: '/dashboard/cashflows', label: 'Доходы' },
  { href: '/dashboard/calendar', label: 'Календарь' },
  { href: '/dashboard/import', label: 'Импорт' },
  { href: '/dashboard/brokers', label: 'Брокеры' },
  { href: '/dashboard/settings', label: 'Настройки' },
] as const;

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
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/dashboard" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden>
              Σ
            </span>
            <span>{APP_NAME}</span>
          </Link>

          <nav aria-label="Основная навигация" className={styles.nav}>
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className={styles.navLink}>
                {item.label}
              </Link>
            ))}
          </nav>

          <div className={styles.actions}>
            <span className={styles.user} title={user.email}>
              {user.email}
              <span className={styles.role}>{user.role}</span>
            </span>
            <ThemeSwitcher size="sm" />
          </div>
        </div>
      </header>

      <main className={styles.main}>{children}</main>
    </div>
  );
}

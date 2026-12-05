'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { ADULT_FOOTER_NAV, ADULT_NAV, isActiveHref, type NavItem } from '@/lib/nav';

import { NavIcon } from './NavIcons';
import styles from './Sidebar.module.css';

export type SidebarUser = {
  email: string;
  role: string;
};

type SidebarProps = {
  user: SidebarUser;
  /** Ссылка на детский режим показывается только тем, у кого есть привязка. */
  childHref?: string;
};

/**
 * Sidebar — постоянная навигация взрослого контура.
 *
 * Клиентский компонент только из-за `usePathname`: подсветка активного
 * пункта требует текущего адреса. Данные (профиль, наличие детского режима)
 * приходят пропсами с сервера, никаких запросов отсюда нет.
 */
export function Sidebar({ user, childHref }: SidebarProps) {
  const pathname = usePathname() ?? '/dashboard';

  const link = (item: NavItem) => {
    const active = isActiveHref(item.href, pathname);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          className={[styles.link, active ? styles.active : ''].filter(Boolean).join(' ')}
          aria-current={active ? 'page' : undefined}
          title={item.hint}
        >
          <NavIcon name={item.icon} className={styles.icon} />
          <span className={styles.label}>{item.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside className={styles.sidebar} aria-label="Боковая навигация">
      <Link href="/dashboard" className={styles.brand}>
        <span className={styles.brandMark} aria-hidden>
          Σ
        </span>
        <span className={styles.brandText}>
          <span className={styles.brandName}>Invest Tracker</span>
          <span className={styles.brandHint}>портфель и дивиденды</span>
        </span>
      </Link>

      <nav aria-label="Основная навигация" className={styles.nav}>
        <ul className={styles.list}>{ADULT_NAV.map(link)}</ul>
      </nav>

      {childHref ? (
        <Link href={childHref} className={styles.childLink}>
          <NavIcon name="child" className={styles.icon} />
          <span className={styles.label}>Детский режим</span>
        </Link>
      ) : null}

      <div className={styles.bottom}>
        <ul className={styles.list}>{ADULT_FOOTER_NAV.map(link)}</ul>

        <div className={styles.theme}>
          <span className={styles.themeLabel}>Тема</span>
          <ThemeSwitcher size="sm" />
        </div>

        <div className={styles.profile}>
          <span className={styles.avatar} aria-hidden>
            {user.email.slice(0, 1).toUpperCase()}
          </span>
          <span className={styles.profileText}>
            <span className={styles.email} title={user.email}>
              {user.email}
            </span>
            <span className={styles.role}>{user.role}</span>
          </span>
        </div>
      </div>
    </aside>
  );
}

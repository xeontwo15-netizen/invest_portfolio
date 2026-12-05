'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { Sheet } from '@/components/ui/Sheet';
import { ADULT_FOOTER_NAV, ADULT_NAV, isActiveHref } from '@/lib/nav';

import { NavIcon } from './NavIcons';
import styles from './MobileNav.module.css';

type MobileNavProps = {
  user: { email: string; role: string };
  childHref?: string;
};

/**
 * Мобильное меню: hamburger → Sheet.
 *
 * Ссылки внутри панели закрывают её по клику (навигация всё равно происходит),
 * иначе панель остаётся висеть над новой страницей.
 */
export function MobileNav({ user, childHref }: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? '/dashboard';

  const renderLink = (href: string, label: string, icon: Parameters<typeof NavIcon>[0]['name'], hint?: string) => {
    const active = isActiveHref(href, pathname);
    return (
      <li key={href}>
        <Link
          href={href}
          className={[styles.link, active ? styles.active : ''].filter(Boolean).join(' ')}
          aria-current={active ? 'page' : undefined}
          onClick={() => setOpen(false)}
        >
          <NavIcon name={icon} className={styles.icon} />
          <span className={styles.linkText}>
            <span className={styles.linkLabel}>{label}</span>
            {hint ? <span className={styles.linkHint}>{hint}</span> : null}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <>
      <button
        type="button"
        className={styles.hamburger}
        aria-label="Открыть меню"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className={styles.bars} aria-hidden>
          <span />
          <span />
          <span />
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Меню" size="md">
        <nav aria-label="Основная навигация">
          <ul className={styles.list}>
            {ADULT_NAV.map((item) => renderLink(item.href, item.label, item.icon, item.hint))}
            {ADULT_FOOTER_NAV.map((item) => renderLink(item.href, item.label, item.icon, item.hint))}
            {childHref ? renderLink(childHref, 'Детский режим', 'child', 'Игрушечный портфель и курсы') : null}
          </ul>
        </nav>

        <div className={styles.bottom}>
          <div className={styles.row}>
            <span className={styles.caption}>Тема</span>
            <ThemeSwitcher size="sm" />
          </div>
          <div className={styles.row}>
            <span className={styles.caption}>{user.email}</span>
            <span className={styles.role}>{user.role}</span>
          </div>
        </div>
      </Sheet>
    </>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { CHILD_NAV, isActiveHref } from '@/lib/nav';

import styles from './ChildNav.module.css';

/**
 * Детская навигация — крупные «кнопки-таблетки».
 *
 * Клиентский компонент только из-за `usePathname`: нужен `aria-current` и
 * подсветка. Взрослые правила навигации здесь не работают намеренно —
 * у ребёнка три адреса, и все настоящие.
 */
export function ChildNav() {
  const pathname = usePathname() ?? '/child';

  return (
    <nav aria-label="Детский режим" className={styles.nav}>
      {CHILD_NAV.map((item) => {
        const active = item.href.includes('#') ? false : isActiveHref(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={[styles.link, active ? styles.active : ''].filter(Boolean).join(' ')}
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

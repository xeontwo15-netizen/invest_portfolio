'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { ADULT_NAV, isActiveHref } from '@/lib/nav';

import styles from './Breadcrumbs.module.css';
import type { Crumb } from '@/lib/nav';

/**
 * Крошки. На `/asset/[id]` последний сегмент — это id, поэтому страница
 * может передать готовый хвост (`trail`), например имя актива. Без trail
 * показывается «Актив» — читаемо, но без угадывания.
 */
export function Breadcrumbs({ trail }: { trail?: Crumb[] }) {
  const pathname = usePathname() ?? '/dashboard';

  const crumbs = (() => {
    if (pathname.startsWith('/asset/')) {
      return [{ href: '/dashboard', label: 'Обзор' }, ...(trail ?? [{ label: 'Актив' }])];
    }
    if (pathname === '/dashboard') return [{ label: 'Обзор' }];

    const match = [...ADULT_NAV]
      .filter((item) => item.href !== '/dashboard' && isActiveHref(item.href, pathname))
      .sort((a, b) => b.href.length - a.href.length)[0];

    if (!match) return [{ href: '/dashboard', label: 'Обзор' }];
    return [
      { href: '/dashboard', label: 'Обзор' },
      isActiveHref(match.href, pathname) && match.href !== pathname
        ? { href: match.href, label: match.label }
        : { label: match.label },
    ];
  })();

  return (
    <nav aria-label="Хлебные крошки" className={styles.nav}>
      <ol className={styles.list}>
        {crumbs.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`} className={styles.item}>
            {crumb.href ? (
              <Link href={crumb.href} className={styles.link}>
                {crumb.label}
              </Link>
            ) : (
              <span className={styles.current} aria-current="page">
                {crumb.label}
              </span>
            )}
            {index < crumbs.length - 1 ? (
              <span className={styles.sep} aria-hidden>
                /
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

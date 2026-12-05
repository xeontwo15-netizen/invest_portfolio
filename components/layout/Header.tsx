'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/Button';

import { Breadcrumbs } from './Breadcrumbs';
import { MobileNav } from './MobileNav';
import type { Crumb } from '@/lib/nav';
import styles from './Header.module.css';

export type HeaderProps = {
  /** Название портфеля: если портфелей несколько — это переключатель, не текст. */
  portfolioName?: string;
  /** Когда последний раз пришли данные брокера (ISO), для индикатора. */
  syncedAt?: string | null;
  trail?: Crumb[];
  user: { email: string; role: string };
  childHref?: string;
};

const time = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/**
 * Header — шапка рабочей области: где я (крошки), какой портфель, когда
 * обновлялись данные. Кнопка «Обновить» вызывает `router.refresh()`: серверные
 * компоненты перезапрашивают данные без потери состояния клиента.
 */
export function Header({ portfolioName, syncedAt, trail, user, childHref }: HeaderProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const synced = syncedAt ? time(syncedAt) : null;

  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <MobileNav user={user} childHref={childHref} />
        <div className={styles.titles}>
          <Breadcrumbs trail={trail} />
          <p className={styles.portfolio}>
            {portfolioName ?? 'Портфель не выбран'}
            {portfolioName ? <span className={styles.portfolioHint}> · оценка по последним данным</span> : null}
          </p>
        </div>
      </div>

      <div className={styles.right}>
        <p className={styles.sync} aria-live="polite">
          <span className={[styles.dot, synced ? styles.dotOk : styles.dotIdle].join(' ')} aria-hidden />
          {pending ? 'Обновляем…' : synced ? `Данные от ${synced}` : 'Ручное обновление'}
        </p>
        <Button
          size="sm"
          variant="secondary"
          loading={pending}
          loadingText="Обновляем"
          onClick={() => startTransition(() => router.refresh())}
        >
          Обновить
        </Button>
      </div>
    </header>
  );
}

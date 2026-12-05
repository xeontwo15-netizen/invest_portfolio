'use client';

import { useId, useState } from 'react';

import styles from './Tabs.module.css';

export type TabItem = {
  id: string;
  label: string;
  /** Бейдж справа от подписи (счётчик активов, «new»). */
  badge?: React.ReactNode;
  disabled?: boolean;
};

/**
 * Tabs — переключение портфелей и разделов одной сущности.
 *
 * Правила:
 *  - это переключатель представления, а не навигация: адрес не меняется;
 *  - roving tabindex: в таб-порядке одна вкладка, внутри — стрелки;
 *  - Home/End прыгают к краям; активация автоматическая (без Enter).
 *
 * id вкладки должны быть уникальны на странице: панель связывается с кнопкой
 * по `tabpanel-<id>` / `tab-<id>`.
 */
export type TabsProps = {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  label: string;
  variant?: 'underline' | 'pills';
  className?: string;
};

export function Tabs({ items, value, defaultValue, onChange, label, variant = 'underline', className }: TabsProps) {
  const firstEnabled = items.find((item) => !item.disabled)?.id ?? '';
  const [internal, setInternal] = useState(defaultValue ?? firstEnabled);
  const current = value ?? internal;

  function select(id: string) {
    if (value === undefined) setInternal(id);
    onChange?.(id);
  }

  function step(from: string, direction: 1 | -1) {
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) return;
    const index = Math.max(0, enabled.findIndex((item) => item.id === from));
    const next = enabled[(index + direction + enabled.length) % enabled.length];
    if (!next) return;
    select(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={[styles.list, variant === 'pills' ? styles.pills : styles.underline, className]
        .filter(Boolean)
        .join(' ')}
    >
      {items.map((item) => {
        const selected = item.id === current;
        return (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`tabpanel-${item.id}`}
            aria-disabled={item.disabled || undefined}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            className={[styles.tab, selected ? styles.active : ''].filter(Boolean).join(' ')}
            onClick={() => select(item.id)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault();
                step(item.id, 1);
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault();
                step(item.id, -1);
              } else if (event.key === 'Home') {
                event.preventDefault();
                step(current, -1);
                const first = items.find((entry) => !entry.disabled);
                if (first) {
                  select(first.id);
                  document.getElementById(`tab-${first.id}`)?.focus();
                }
              } else if (event.key === 'End') {
                event.preventDefault();
                const last = [...items].reverse().find((entry) => !entry.disabled);
                if (last) {
                  select(last.id);
                  document.getElementById(`tab-${last.id}`)?.focus();
                }
              }
            }}
          >
            <span>{item.label}</span>
            {item.badge ? <span className={styles.badge}>{item.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Панель вкладки: рендерится только для активной вкладки. */
export function TabPanel({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={`tabpanel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={0} className={styles.panel}>
      {children}
    </div>
  );
}

/** Хук для контролируемого состояния вкладок в витрине и на экранах. */
export function useTabs(initial: string) {
  const [value, setValue] = useState(initial);
  const panelId = useId();
  return { value, setValue, panelId };
}

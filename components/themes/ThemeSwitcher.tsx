'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';

import { THEMES, THEME_LABELS, isThemeName, type ThemeName } from './ThemeProvider';
import styles from './ThemeSwitcher.module.css';

/**
 * Переключатель трёх тем — сегментированный контрол в стиле iOS.
 *
 * Props:
 *   className?  — дополнительный класс на контейнер (выравнивание в хедере);
 *   showLabels? — показывать подписи на узких экранах (по умолчанию только
 *                 иконка, подпись видна с 720px);
 *   size?       — 'sm' | 'md', задел под компактный хедер таблиц.
 *
 * Доступность: role="radiogroup" + role="radio" + aria-checked; стрелки
 * перемещают выбор. Тема применяется мгновенно, без перезагрузки.
 */

const ICONS: Record<ThemeName, string> = {
  dark: '◐',
  light: '☀',
  game: '★',
};

type ThemeSwitcherProps = {
  className?: string;
  showLabels?: boolean;
  size?: 'sm' | 'md';
};

export function ThemeSwitcher({ className, showLabels = false, size = 'md' }: ThemeSwitcherProps) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // До гидрации тема на сервере неизвестна: рендерим нейтральное состояние,
  // иначе React заругается на несовпадение aria-checked.
  useEffect(() => setMounted(true), []);

  const current: ThemeName = isThemeName(theme) ? theme : 'dark';

  const select = (next: ThemeName) => setTheme(next);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const index = THEMES.indexOf(current);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = THEMES[(index + delta + THEMES.length) % THEMES.length];
    if (next) select(next);
  };

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(' ')}
      role="radiogroup"
      aria-label="Оформление"
      data-size={size}
      onKeyDown={onKeyDown}
    >
      {THEMES.map((name) => {
        const checked = mounted && name === current;
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={styles.option}
            onClick={() => select(name)}
            title={THEME_LABELS[name]}
          >
            <span className={styles.icon} aria-hidden>
              {ICONS[name]}
            </span>
            <span className={styles.label} style={showLabels ? { display: 'inline' } : undefined}>
              {THEME_LABELS[name]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';

/**
 * Три темы продукта. Список — единственный источник правды: ThemeSwitcher,
 * документация и страница маскота берут названия отсюда.
 *
 *   dark  — взрослый контур по умолчанию (глубокий фон, карточки с бордером);
 *   light — тот же контур при дневном свете (тени вместо бордеров);
 *   game  — детский режим: пастель, крупные скругления, гид-маскот.
 */
export const THEMES = ['dark', 'light', 'game'] as const;

export type ThemeName = (typeof THEMES)[number];

export const DEFAULT_THEME: ThemeName = 'dark';

export const THEME_LABELS: Record<ThemeName, string> = {
  dark: 'Тёмная',
  light: 'Светлая',
  game: 'Игровая',
};

export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

/**
 * Ставит атрибут data-theme на <html> и запоминает выбор в localStorage.
 *
 * Почему next-themes, а не свой контекст:
 *   - инлайновый скрипт выставляет тему ДО первой отрисовки → нет вспышки
 *     светлой темы у пользователя с тёмной;
 *   - атрибут на <html> позволяет красить и <body>, и порталы, и системные
 *     скроллбары (color-scheme);
 *   - storageKey фиксирован, чтобы тема переживала перезагрузку и переход
 *     между /dashboard и /child.
 *
 * enableSystem={false} осознанно: «системная тема» — это ещё один режим,
 * который пользователь не выбирал и не понимает. Детская тема включается
 * только явно или самим детским контуром.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme={DEFAULT_THEME}
      enableSystem={false}
      enableColorScheme
      themes={[...THEMES]}
      storageKey="invest-tracker-theme"
      disableTransitionOnChange={false}
    >
      {children}
    </NextThemesProvider>
  );
}

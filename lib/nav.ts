/**
 * Конфиг навигации — единственное место, где перечислены адреса.
 *
 * Правило: href существует тогда и только тогда, когда существует page.tsx.
 * Опечатка в конфиге — это битая ссылка в сайдбаре, а не 404 после клика,
 * поэтому список сверяется с app/ при каждом изменении роутов.
 */
export type NavIconName =
  | 'overview'
  | 'portfolios'
  | 'assets'
  | 'cashflows'
  | 'calendar'
  | 'import'
  | 'brokers'
  | 'settings'
  | 'child';

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
  /** Короткое пояснение для мобильного меню и title. */
  hint?: string;
};

/** Взрослый контур: все адреса — из app/(dashboard)/dashboard/*. */
export const ADULT_NAV: readonly NavItem[] = [
  { href: '/dashboard', label: 'Обзор', icon: 'overview', hint: 'Стоимость, доход, ближайшая выплата' },
  { href: '/dashboard/portfolios', label: 'Портфели', icon: 'portfolios', hint: 'Несколько портфелей' },
  { href: '/dashboard/assets', label: 'Активы', icon: 'assets', hint: 'Акции, облигации, вклады' },
  { href: '/dashboard/cashflows', label: 'Доходы', icon: 'cashflows', hint: 'Дивиденды и купоны' },
  { href: '/dashboard/calendar', label: 'Календарь', icon: 'calendar', hint: 'Выплаты по месяцам' },
  { href: '/dashboard/import', label: 'Импорт', icon: 'import', hint: 'CSV и Excel отчётов' },
  { href: '/dashboard/brokers', label: 'Брокеры', icon: 'brokers', hint: 'Подключения и синхронизация' },
];

/** Настройки отдельно: они внизу сайдбара, рядом с профилем. */
export const ADULT_FOOTER_NAV: readonly NavItem[] = [
  { href: '/dashboard/settings', label: 'Настройки', icon: 'settings', hint: 'Темы, детский аккаунт, тариф' },
];

/** Детский контур: app/(child)/child/*. */
export const CHILD_NAV: readonly NavItem[] = [
  { href: '/child', label: 'Портфель', icon: 'portfolios' },
  { href: '/child#courses', label: 'Курсы', icon: 'assets' },
  { href: '/child/goals', label: 'Копилка', icon: 'cashflows' },
];

/**
 * Активность ссылки. `/dashboard` подсвечивается только на самой себе,
 * иначе она «горит» на всех вложенных страницах.
 */
export function isActiveHref(href: string, pathname: string): boolean {
  const clean = href.split('#')[0] ?? href;
  if (!clean || clean === '/') return pathname === '/';
  if (clean === '/dashboard') return pathname === '/dashboard';
  return pathname === clean || pathname.startsWith(`${clean}/`);
}

export type Crumb = { href?: string; label: string };

/** Подписи статических сегментов для крошек. */
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Обзор',
  portfolios: 'Портфели',
  assets: 'Активы',
  cashflows: 'Доходы',
  calendar: 'Календарь',
  import: 'Импорт',
  brokers: 'Брокеры',
  settings: 'Настройки',
  asset: 'Актив',
  child: 'Детский режим',
  goals: 'Копилка',
};

/**
 * Крошки по текущему пути. Динамические сегменты (`/asset/[id]`) без имени
 * показываются как «Актив»: подпись подставляет страница через `trail`.
 *
 * `/portfolio/[id]` пока не существует — когда появится, добавьте ветку
 * `segments[0] === 'portfolio'` рядом с `asset`.
 */
export function breadcrumbsFor(pathname: string, trail?: Crumb[]): Crumb[] {
  const segments = pathname.split('/').filter(Boolean);

  if (segments[0] === 'asset' && segments[1]) {
    return [{ href: '/dashboard', label: 'Обзор' }, ...(trail ?? [{ label: 'Актив' }])];
  }

  const crumbs: Crumb[] = [];
  let acc = '';
  segments.forEach((segment, index) => {
    acc += `/${segment}`;
    const label = SEGMENT_LABELS[segment];
    if (!label) return;
    crumbs.push(index === segments.length - 1 ? { label } : { href: acc, label });
  });

  return crumbs.length > 0 ? crumbs : [{ label: 'Обзор' }];
}

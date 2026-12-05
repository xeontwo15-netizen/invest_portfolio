export type AppRole = 'parent' | 'child' | 'admin';

export const ROLE_LABEL: Record<AppRole, string> = {
  parent: 'Родитель',
  child: 'Ребёнок',
  admin: 'Администратор',
};

/** Роли, которым разрешён взрослый (/dashboard) контур. */
export const DASHBOARD_ROLES: readonly AppRole[] = ['parent', 'admin'];

/** Роли, которым разрешён детский (/child) контур. */
export const CHILD_MODE_ROLES: readonly AppRole[] = ['child', 'parent'];

export const APP_NAME = 'Инвест-трекер';
export const DEFAULT_CURRENCY = 'RUB' as const;
export const PAGE_SIZE = 50;

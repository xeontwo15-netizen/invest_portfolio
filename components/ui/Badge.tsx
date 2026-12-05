import styles from './Badge.module.css';

/**
 * Badge — короткий статус: тип актива, «выплачено», «данные на вчера».
 *
 * Props:
 *   tone      — 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
 *   variant   — 'soft' (default) | 'solid';
 *   size      — 'sm' | 'md' (default) | 'lg';
 *   dot       — точка-индикатор перед текстом (статус без глагола);
 *   icon      — иконка вместо точки.
 *
 * Правило: бейдж не кликается. Если нужен фильтр — это Button variant="ghost"
 * с бейджем внутри (и это осознанная композиция, а не «бейдж-кнопка»).
 */
export type BadgeProps = {
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
  variant?: 'soft' | 'solid';
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
  icon?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

export function Badge({
  tone = 'neutral',
  variant = 'soft',
  size = 'md',
  dot = false,
  icon,
  className,
  children,
}: BadgeProps) {
  return (
    <span
      className={[styles.badge, styles[tone], variant === 'solid' ? styles.solid : '', styles[size], className]
        .filter(Boolean)
        .join(' ')}
    >
      {dot ? <span className={styles.dot} aria-hidden /> : null}
      {icon ? <span aria-hidden>{icon}</span> : null}
      {children}
    </span>
  );
}

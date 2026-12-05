import Link from 'next/link';

import styles from './Button.module.css';

/**
 * Button — единственный способ сделать действие в интерфейсе.
 *
 * Props:
 *   variant   — 'primary' | 'secondary' (default) | 'ghost' | 'danger';
 *   size      — 'sm' | 'md' (default) | 'lg';
 *   loading   — блокирует клик, показывает спиннер, оставляет ширину кнопки;
 *   loadingText — текст во время загрузки (иначе остаётся исходный);
 *   iconLeft / iconRight — ReactNode, слот 16×16;
 *   block     — растянуть на ширину контейнера;
 *   as        — 'button' (default) | 'a' (ссылка-кнопка);
 *   fullWidthAlias? нет: используйте block.
 *
 * Почему не «просто <button>»: в одном компоненте собраны состояния,
 * недоступные через CSS-класс — фокус при клавиатуре, отключение при загрузке,
 * `aria-busy`, сохранение ширины. Это то, что иначе забывается в каждом экране.
 */
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  loadingText?: string;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  block?: boolean;
  /**
   * Ссылка-кнопка: рендерится как `<Link>`, а не `<button>`.
   *
   * Нужна там, где действие — это переход (404, пустое состояние, онбординг):
   * иначе получается либо `<a>` с полной перезагрузкой страницы, либо
   * `onClick={() => router.push()}` — без средней кнопки мыши и без префетча.
   */
  href?: string;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  loadingText,
  iconLeft,
  iconRight,
  block = false,
  className,
  children,
  disabled,
  type = 'button',
  href,
  ...rest
}: ButtonProps) {
  const classes = [styles.button, styles[variant], styles[size], block ? styles.block : '', className]
    .filter(Boolean)
    .join(' ');

  if (href) {
    return (
      <Link href={href} className={classes}>
        {iconLeft ? (
          <span className={styles.icon} aria-hidden>
            {iconLeft}
          </span>
        ) : null}
        <span>{children}</span>
        {iconRight ? (
          <span className={styles.icon} aria-hidden>
            {iconRight}
          </span>
        ) : null}
      </Link>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading ? (
        <span className={styles.icon} aria-hidden>
          <span className={styles.spinner} />
        </span>
      ) : iconLeft ? (
        <span className={styles.icon} aria-hidden>
          {iconLeft}
        </span>
      ) : null}
      <span>{loading && loadingText ? loadingText : children}</span>
      {iconRight && !loading ? (
        <span className={styles.icon} aria-hidden>
          {iconRight}
        </span>
      ) : null}
    </button>
  );
}

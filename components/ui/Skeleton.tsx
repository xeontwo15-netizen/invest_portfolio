import styles from './Skeleton.module.css';

/**
 * Skeleton — заглушка на время загрузки. Задача: сохранить геометрию будущего
 * контента, чтобы страница не «прыгала» (CLS), а не украсить ожидание.
 *
 * Props:
 *   variant  — 'rect' (default) | 'text' | 'title' | 'circle';
 *   width    — CSS-ширина ('100%', '48px', 240);
 *   height   — CSS-высота;
 *   radius   — переопределить скругление (для карточек);
 *   lines    — для variant="text": сколько строк (последняя короче);
 *   className.
 *
 * Правило: скелет повторяет структуру реального блока (3 строки текста — 3
 * строки скелета), иначе переход «скелет → контент» выглядит как сбой.
 */
export type SkeletonProps = {
  variant?: 'rect' | 'text' | 'title' | 'circle';
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  lines?: number;
  className?: string;
};

export function Skeleton({ variant = 'rect', width, height, radius, lines = 3, className }: SkeletonProps) {
  const style: React.CSSProperties = { width, height, borderRadius: radius };

  if (variant === 'text') {
    return (
      <div className={[styles.lines, className].filter(Boolean).join(' ')} aria-hidden>
        {Array.from({ length: lines }).map((_, index) => (
          <span
            key={index}
            className={styles.skeleton + ' ' + styles.text}
            /* Последняя строка короче — так текст читается как текст. */
            style={{ height, borderRadius: radius, width: index === lines - 1 ? '60%' : width }}
          />
        ))}
      </div>
    );
  }

  return (
    <span
      aria-hidden
      className={[styles.skeleton, styles[variant], className].filter(Boolean).join(' ')}
      style={style}
    />
  );
}

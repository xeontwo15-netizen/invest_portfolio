import styles from './ProgressBar.module.css';

/**
 * ProgressBar — прогресс к цели ребёнка и «заполненность» бюджета у взрослого.
 * Один компонент на два контекста: меняется только размер и тон.
 *
 * Props:
 *   value        — 0…max; безопасно ограничивается (отрицательное → 0).
 *                  Не задаётся при indeterminate — ширина неизвестна по смыслу;
 *   max          — по умолчанию 100;
 *   tone         — 'accent' (default) | 'success' | 'warning' | 'danger' | 'info' | 'violet';
 *   size         — 'sm' | 'md' (default) | 'lg';
 *   label        — подпись слева над полосой;
 *   valueLabel   — что показать справа: строка или форматтер (по умолчанию «64 %»);
 *   indeterminate — «идёт синхронизация»: ширина неизвестна;
 *   striped      — полосатый залив (ожидание данных);
 *   hideTrack    — только подписи (задел под «прогресс в строке таблицы»).
 *
 * Доступность: role="progressbar" + aria-valuenow/min/max/label. Для
 * indeterminate aria-valuenow не выставляется — это корректно по ARIA.
 */
type ProgressBarBaseProps = {
  max?: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet';
  size?: 'sm' | 'md' | 'lg';
  label?: React.ReactNode;
  valueLabel?: React.ReactNode;
  striped?: boolean;
  hideTrack?: boolean;
  className?: string;
};

/**
 * Объединение, а не `value?: number`: у бесконечного прогресса значения нет
 * вовсе, и вызывающий код не должен придумывать фальшивый `value={0}`,
 * который потом отрисуется как «0 %».
 */
export type ProgressBarProps = ProgressBarBaseProps &
  (
    | { indeterminate: true; value?: number }
    | { indeterminate?: false; value: number }
  );

export function ProgressBar(props: ProgressBarProps) {
  const {
    max = 100,
    tone = 'accent',
    size = 'md',
    label,
    valueLabel,
    striped = false,
    hideTrack = false,
    className,
  } = props;
  const indeterminate = props.indeterminate === true;
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(Math.max(props.value ?? 0, 0), safeMax);
  const percent = indentPercent(clamped, safeMax);

  return (
    <div
      className={[
        styles.wrapper,
        styles[tone],
        styles[size],
        indeterminate ? styles.indeterminate : '',
        striped ? styles.striped : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {label || valueLabel ? (
        <div className={styles.labels}>
          <span>{label}</span>
          {valueLabel ? <span className={styles.value}>{valueLabel}</span> : null}
        </div>
      ) : null}

      {hideTrack ? null : (
        <div
          className={styles.track}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={safeMax}
          aria-valuenow={indeterminate ? undefined : clamped}
          aria-label={typeof label === 'string' ? label : undefined}
        >
          <div className={styles.bar} style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}

/** Округление вниз до целых процентов: 99.8 % не должно выглядеть как 100 %. */
function indentPercent(value: number, max: number): number {
  return Math.floor((value / max) * 100);
}

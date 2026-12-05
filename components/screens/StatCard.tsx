import styles from './StatCard.module.css';

/**
 * Метрика на главном экране.
 *
 * Props:
 *   label     — что считаем («Стоимость портфеля»);
 *   value     — уже отформатированная строка (форматирование — в lib/format);
 *   hint      — короткое пояснение под числом («по последним оценкам»);
 *   tone      — 'default' | 'positive' | 'negative' | 'muted' — цвет числа;
 *   trend     — бейдж/стрелка справа от значения (готовый узел);
 *   accent    — выделенная карточка (одна на экран, главная цифра);
 *   footnote  — нижняя строка: метка свежести, источник.
 *
 * Серверный компонент: ни интерактива, ни состояния — только разметка.
 */
export type StatCardProps = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'default' | 'positive' | 'negative' | 'muted';
  trend?: React.ReactNode;
  accent?: boolean;
  footnote?: React.ReactNode;
  className?: string;
};

export function StatCard({ label, value, hint, tone = 'default', trend, accent = false, footnote, className }: StatCardProps) {
  return (
    <article className={[styles.card, accent ? styles.accent : '', className].filter(Boolean).join(' ')}>
      <p className={styles.label}>{label}</p>
      <div className={styles.valueRow}>
        <p className={[styles.value, styles[tone]].join(' ')}>{value}</p>
        {trend ? <span className={styles.trend}>{trend}</span> : null}
      </div>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
      {footnote ? <p className={styles.footnote}>{footnote}</p> : null}
    </article>
  );
}

import styles from './PortfolioSummary.module.css';

/**
 * PortfolioSummary — верхняя строка портфеля: стоимость, изменение за день,
 * доход за год вперёд и ближайшая выплата.
 *
 * Правила чисел: всё через `font-variant-numeric: tabular-nums`, валюта —
 * отдельным `span` (чтобы при смене разрядности строка не «прыгала»),
 * знак изменения — частью значения, а не иконкой.
 */
export type PortfolioSummaryProps = {
  total: number;
  currency: string;
  changeAbs?: number;
  changePct?: number;
  incomeYear?: number;
  nextPayment?: { amount: number; title: string; date: string };
  loading?: boolean;
  className?: string;
};

const money = (value: number, currency: string) =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value) + ' ' + currency;

const signed = (value: number, currency: string) =>
  (value > 0 ? '+' : value < 0 ? '−' : '') + money(Math.abs(value), currency);

export function PortfolioSummary({
  total,
  currency,
  changeAbs,
  changePct,
  incomeYear,
  nextPayment,
  loading = false,
  className,
}: PortfolioSummaryProps) {
  const up = (changePct ?? 0) >= 0;

  return (
    <section className={[styles.summary, className].filter(Boolean).join(' ')} aria-busy={loading || undefined}>
      <div className={styles.layout}>
        <div className={styles.main}>
        <p className={styles.label}>Стоимость портфеля</p>
        <p className={styles.total}>
          {loading ? <span className={styles.placeholder}>— — —</span> : money(total, currency)}
        </p>
        {changePct !== undefined && !loading ? (
          <p className={[styles.change, up ? styles.up : styles.down].join(' ')}>
            <span aria-hidden>{up ? '▲' : '▼'}</span>
            <span>{signed(changeAbs ?? 0, currency)}</span>
            <span className={styles.pct}>
              ({up ? '+' : '−'}
              {Math.abs(changePct).toFixed(1)} %)
            </span>
            <span className={styles.srOnly}>за день</span>
          </p>
        ) : null}
      </div>

      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>Доход за год вперёд</dt>          <dd className={styles.value}>{incomeYear !== undefined ? money(incomeYear, currency) : '—'}</dd>
          <p className={styles.note}>прогноз по графику выплат</p>
        </div>
        <div className={styles.fact}>
          <dt>Ближайшая выплата</dt>
          <dd className={styles.value}>{nextPayment ? money(nextPayment.amount, currency) : '—'}</dd>
          <p className={styles.note}>{nextPayment ? `${nextPayment.title} · ${nextPayment.date}` : 'нет запланированных'}</p>
        </div>
      </dl>
      </div>
    </section>
  );
}

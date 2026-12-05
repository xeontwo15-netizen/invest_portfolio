import { Badge } from '@/components/ui/Badge';

import styles from './AssetRow.module.css';

const TYPE_ICON: Record<string, string> = {
  stock: '📈',
  bond: '🧾',
  etf: '📦',
  crypto: '🪙',
  deposit: '🏦',
  realty: '🏠',
  metal: '🥇',
  loan_given: '🤝',
  pension: '🧓',
  structured: '🧩',
  other: '•',
};

const TYPE_LABEL: Record<string, string> = {
  stock: 'Акция',
  bond: 'Облигация',
  etf: 'Фонд',
  crypto: 'Криптовалюта',
  deposit: 'Вклад',
  realty: 'Недвижимость',
  metal: 'Металл',
  loan_given: 'Займ',
  pension: 'Пенсия',
  structured: 'Структурный',
  other: 'Другое',
};

export type AssetRowProps = {
  type: string;
  name: string;
  subtitle?: string;
  quantity: number;
  unit: string;
  value: number;
  currency: string;
  yieldPct?: number;
  changePct?: number;
  /** Оценка старше недели — показываем бейдж, а не скрываем цифру. */
  stale?: boolean;
  onClick?: () => void;
};

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const qf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

/**
 * AssetRow — строка актива: тип, название, количество, стоимость, доходность.
 * Кликабельность включается пропсом onClick (становится <button>):
 * строка-ссылка обязана быть кнопкой, а не div с role="link".
 */
export function AssetRow({
  type,
  name,
  subtitle,
  quantity,
  unit,
  value,
  currency,
  yieldPct,
  changePct,
  stale = false,
  onClick,
}: AssetRowProps) {
  const content = (
    <span className={styles.grid}>
      <span className={styles.icon} aria-hidden>
        {TYPE_ICON[type] ?? '•'}
      </span>

      <span className={styles.name}>
        <span className={styles.nameText}>
          {name}
          {stale ? <Badge tone="warning" size="sm" dot>цена не сегодня</Badge> : null}
        </span>
        <span className={styles.meta}>
          {TYPE_LABEL[type] ?? type}
          {subtitle ? ` · ${subtitle}` : ''}
        </span>
      </span>

      <span className={styles.quantity}>
        {qf.format(quantity)} {unit}
      </span>

      <span className={styles.value}>
        {nf.format(value)} {currency}
      </span>

      <span className={styles.yield}>
        {yieldPct === undefined ? '—' : `${yieldPct > 0 ? '+' : ''}${yieldPct.toFixed(1)} %`}
      </span>

      <span className={[styles.change, (changePct ?? 0) >= 0 ? styles.up : styles.down].join(' ')}>
        {changePct === undefined ? '—' : `${changePct > 0 ? '+' : ''}${changePct.toFixed(1)} %`}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button type="button" className={[styles.row, styles.clickable].join(' ')} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={styles.row}>{content}</div>;
}

/** Шапка списка — отдельным компонентом, чтобы колонки совпадали с AssetRow. */
export function AssetRowHeader() {
  return (
    <div className={[styles.row, styles.header].join(' ')} aria-hidden>
      <span className={styles.grid}>
        <span />
        <span>Актив</span>
        <span className={styles.quantity}>Кол-во</span>
        <span className={styles.value}>Стоимость</span>
        <span className={styles.yield}>Доходность</span>
        <span className={styles.change}>За день</span>
      </span>
    </div>
  );
}

import { Badge } from '@/components/ui/Badge';

import styles from './CashflowList.module.css';

export type CashflowItem = {
  id: string;
  date: string;
  title: string;
  type: string;
  amount: number;
  currency: string;
  status: 'received' | 'planned' | 'canceled';
};

const TYPE_LABEL: Record<string, string> = {
  dividend: 'Дивиденд',
  coupon: 'Купон',
  rent: 'Аренда',
  interest: 'Процент',
  amortization: 'Амортизация',
  other: 'Прочее',
};

const STATUS: Record<CashflowItem['status'], { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  received: { label: 'Получено', tone: 'success' },
  planned: { label: 'План', tone: 'warning' },
  canceled: { label: 'Отменено', tone: 'neutral' },
};

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

/**
 * CashflowList — история выплат: полученные и запланированные в одном списке.
 *
 * Смысл: не разделяем на две колонки — пользователь спрашивает «что было и что
 * будет», а порядок даёт дата. Статус — бейджем, а не цветом строки: цвет в
 * таблице уже занят изменением цены.
 */
export type CashflowListProps = {
  items: CashflowItem[];
  emptyText?: string;
  className?: string;
};

export function CashflowList({ items, emptyText = 'Выплат пока нет', className }: CashflowListProps) {
  if (items.length === 0) {
    return <p className={styles.empty}>{emptyText}</p>;
  }

  return (
    <ul className={[styles.list, className].filter(Boolean).join(' ')}>
      {items.map((item) => {
        const status = STATUS[item.status];
        return (
          <li key={item.id} className={styles.item}>
            <time className={styles.date} dateTime={item.date}>
              {item.date}
            </time>
            <span className={styles.title}>
              {item.title}
              <span className={styles.type}>{TYPE_LABEL[item.type] ?? item.type}</span>
            </span>
            <span className={styles.amount}>
              {nf.format(item.amount)} {item.currency}
            </span>
            <Badge tone={status.tone} size="sm" dot>
              {status.label}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

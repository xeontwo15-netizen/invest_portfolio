import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

import styles from './BrokerCard.module.css';

const BROKER_ICON: Record<string, string> = {
  tinkoff: '🟡',
  t: '🟡',
  finam: '🟢',
  bcs: '🔵',
  alor: '🟠',
  sber: '💚',
  vtb: '🔷',
  alfa: '🔴',
  other: '⚪',
};

export type BrokerStatus = 'connected' | 'token_expired' | 'not_connected' | 'syncing';

const STATUS_META: Record<BrokerStatus, { label: string; tone: 'success' | 'warning' | 'neutral' | 'info' }> = {
  connected: { label: 'Подключён', tone: 'success' },
  syncing: { label: 'Синхронизация', tone: 'info' },
  token_expired: { label: 'Токен истёк', tone: 'warning' },
  not_connected: { label: 'Не подключён', tone: 'neutral' },
};

/**
 * BrokerCard — подключение брокера: иконка, название, способ, статус, действие.
 *
 * Правило про токены: карточка никогда не показывает сам токен и не предлагает
 * «показать» — только статус и дату подключения. Ввод токена — в диалоге,
 * который вызывает `onConnect`.
 */
export type BrokerCardProps = {
  broker: string;
  label: string;
  method: 'api' | 'parser';
  status: BrokerStatus;
  note?: string;
  connectedAt?: string;
  onConnect?: () => void;
  onSync?: () => void;
  actionLabel?: string;
  className?: string;
};

export function BrokerCard({
  broker,
  label,
  method,
  status,
  note,
  connectedAt,
  onConnect,
  onSync,
  actionLabel,
  className,
}: BrokerCardProps) {
  const meta = STATUS_META[status];
  const connected = status === 'connected' || status === 'syncing';
  const primaryLabel = actionLabel ?? (connected ? 'Синхронизировать' : method === 'api' ? 'Подключить API' : 'Загрузить отчёт');
  const primaryHandler = connected ? onSync : onConnect;

  return (
    <article className={[styles.card, className].filter(Boolean).join(' ')}>
      <header className={styles.head}>
        <span className={styles.icon} aria-hidden>
          {BROKER_ICON[broker] ?? '⚪'}
        </span>
        <div className={styles.titles}>
          <h3 className={styles.name}>{label}</h3>
          <p className={styles.method}>{method === 'api' ? 'API · токен хранится в зашифрованном виде' : 'Разбор отчёта · CSV/Excel'}</p>
        </div>
        <Badge tone={meta.tone} size="sm" dot>
          {meta.label}
        </Badge>
      </header>

      {note ? <p className={styles.note}>{note}</p> : null}
      {connectedAt ? <p className={styles.note}>подключено {connectedAt}</p> : null}

      <div className={styles.actions}>
        <Button size="sm" variant={connected ? 'secondary' : 'primary'} onClick={primaryHandler}>
          {primaryLabel}
        </Button>
        {status === 'token_expired' ? (
          <Button size="sm" variant="ghost" onClick={onConnect}>
            Обновить токен
          </Button>
        ) : null}
      </div>
    </article>
  );
}

'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatDate, formatDayMonth, formatMonthLabel, formatMoney, formatPercent, plural } from '@/lib/format';
import { CASHFLOW_TYPE_LABEL, labelOf } from '@/lib/labels';
import type { CalendarData, CalendarItem } from '@/lib/screens/calendar';
import styles from './CalendarView.module.css';

/**
 * Календарь выплат — единственный интерактив экрана.
 *
 * Почему клиентский компонент: переключение «месяц/список» — это локальное
 * состояние представления, а не навигация. Данные уже отрендерены сервером,
 * поэтому переключение мгновенное и не требует запроса.
 *
 * Месяц листается ссылками (?year=&month=) — так состояние календаря
 * шарится ссылкой и переживает перезагрузку, а сервер заново считает месяц.
 */

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

type Props = {
  data: CalendarData;
  /** Ссылки на соседние месяцы считаются на сервере — клиент их не собирает. */
  prevHref: string;
  nextHref: string;
  todayHref: string;
};

export function CalendarView({ data, prevHref, nextHref, todayHref }: Props) {
  const [view, setView] = useState<'month' | 'list'>('month');

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of data.items) {
      const key = item.date.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [data.items]);

  const daysInMonth = new Date(data.year, data.month, 0).getDate();
  const firstWeekday = (new Date(data.year, data.month - 1, 1).getDay() + 6) % 7; // Пн = 0
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const total = data.totals.received + data.totals.planned;
  const receivedShare = total > 0 ? Math.round((data.totals.received / total) * 100) : 0;

  return (
    <div className={styles.wrap}>
      <Card>
        <CardHeader
          title={formatMonthLabel(data.year, data.month)}
          subtitle={`${data.items.length} ${plural(data.items.length, ['выплата', 'выплаты', 'выплат'])} в этом месяце`}
          action={
            <div className={styles.toolbar}>
              <div className={styles.viewSwitch} role="group" aria-label="Вид календаря">
                <button
                  type="button"
                  className={styles.viewButton}
                  aria-pressed={view === 'month'}
                  onClick={() => setView('month')}
                >
                  Месяц
                </button>
                <button
                  type="button"
                  className={styles.viewButton}
                  aria-pressed={view === 'list'}
                  onClick={() => setView('list')}
                >
                  Список
                </button>
              </div>
              <div className={styles.nav}>
                <Link href={prevHref} className={styles.navButton} aria-label="Предыдущий месяц">
                  ←
                </Link>
                <Link href={todayHref} className={styles.navToday}>
                  Сегодня
                </Link>
                <Link href={nextHref} className={styles.navButton} aria-label="Следующий месяц">
                  →
                </Link>
              </div>
            </div>
          }
        />
        <CardBody>
          <div className={styles.totals}>
            <div>
              <p className={styles.totalLabel}>Получено</p>
              <p className={styles.totalValue}>{formatMoney(data.totals.received, data.baseCurrency)}</p>
            </div>
            <div>
              <p className={styles.totalLabel}>Ожидается</p>
              <p className={styles.totalValueMuted}>{formatMoney(data.totals.planned, data.baseCurrency)}</p>
            </div>
            <div className={styles.progressBox}>
              <ProgressBar
                value={receivedShare}
                tone="success"
                label="Доля подтверждённых выплат месяца"
                valueLabel={formatPercent(receivedShare, 0)}
              />
            </div>
          </div>

          {view === 'month' ? (
            <div className={styles.grid} role="grid" aria-label={`Выплаты за ${formatMonthLabel(data.year, data.month)}`}>
              {WEEKDAYS.map((day) => (
                <div key={day} className={styles.weekday} role="columnheader">
                  {day}
                </div>
              ))}
              {cells.map((day, index) => {
                if (day === null) return <div key={`empty-${index}`} className={styles.emptyCell} aria-hidden />;
                const iso = `${data.year}-${String(data.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const items = byDay.get(iso) ?? [];
                const hasReceived = items.some((item) => item.isReceived);
                return (
                  <div key={iso} className={styles.day} role="gridcell">
                    <span className={styles.dayNumber}>{day}</span>
                    <div className={styles.chips}>
                      {items.slice(0, 2).map((item) => (
                        <span
                          key={item.id}
                          className={item.isReceived ? styles.chipReceived : styles.chipPlanned}
                          title={`${item.assetName}: ${formatMoney(item.amount, item.currency)}`}
                        >
                          {formatMoney(item.amount, item.currency)}
                        </span>
                      ))}
                      {items.length > 2 ? <span className={styles.chipMore}>+{items.length - 2}</span> : null}
                    </div>
                    {items.length > 0 ? (
                      <span className="visually-hidden">
                        {items.length} {plural(items.length, ['выплата', 'выплаты', 'выплат'])}, {hasReceived ? 'есть полученные' : 'прогноз'}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : data.items.length === 0 ? (
            <EmptyState
              compact
              title="В этом месяце выплат нет"
              description="Проверьте соседние месяцы — дивиденды часто приходят пачками. Будущие выплаты подтягиваются из отчётов и календаря эмитентов."
              mascot="waiting"
            />
          ) : (
            <ul className={styles.list}>
              {data.items.map((item) => (
                <li key={item.id} className={styles.listRow}>
                  <span className={styles.listDate}>{formatDayMonth(item.date)}</span>
                  <span className={styles.listMain}>
                    <Link href={`/asset/${item.assetId}`} className={styles.listAsset}>
                      {item.assetName}
                    </Link>
                    <span className={styles.listType}>{labelOf(CASHFLOW_TYPE_LABEL, item.type)}</span>
                  </span>
                  <span className={item.isReceived ? styles.listAmount : styles.listAmountMuted}>
                    {formatMoney(item.amount, item.currency)}
                  </span>
                  <Badge tone={item.isReceived ? 'success' : 'neutral'} size="sm" dot>
                    {item.isReceived ? 'получено' : 'прогноз'}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <div className={styles.bottom}>
        <Card>
          <CardHeader title="Год по месяцам" subtitle="полученное и запланированное" />
          <CardBody>
            <ul className={styles.yearStrip}>
              {data.yearMonths.map((month) => {
                const sum = month.planned + month.received;
                const max = Math.max(...data.yearMonths.map((m) => m.planned + m.received), 1);
                return (
                  <li key={month.month} className={styles.yearItem}>
                    <div className={styles.yearBarTrack} aria-hidden>
                      <div className={styles.yearBarPlanned} style={{ height: `${Math.max(4, (sum / max) * 100)}%` }}>
                        <div className={styles.yearBarReceived} style={{ height: sum > 0 ? `${(month.received / sum) * 100}%` : '0%' }} />
                      </div>
                    </div>
                    <span className={styles.yearLabel} style={{ color: month.month === data.month ? 'var(--accent)' : undefined }}>
                      {new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(new Date(2024, month.month - 1, 1)).replace('.', '')}
                    </span>
                    <span className={styles.yearValue}>{sum > 0 ? formatMoney(sum, data.baseCurrency) : '—'}</span>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Скоро" subtitle="ближайшие шесть выплат" />
          <CardBody>
            {data.upcoming.length === 0 ? (
              <p className={styles.mutedText}>Запланированных выплат нет — добавьте дивиденды в карточке актива.</p>
            ) : (
              <ul className={styles.upcoming}>
                {data.upcoming.map((item) => (
                  <li key={item.id}>
                    <span className={styles.upcomingDate}>{formatDate(item.date)}</span>
                    <span className={styles.upcomingName}>{item.assetName}</span>
                    <span className={styles.upcomingAmount}>{formatMoney(item.amount, item.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

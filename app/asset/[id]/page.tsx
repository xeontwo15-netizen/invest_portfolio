import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ValuationChart } from '@/components/screens/ValuationChart';
import { Disclaimer } from '@/components/screens/Disclaimer';
import { RefreshButton } from '@/components/screens/RefreshButton';
import { StatCard } from '@/components/screens/StatCard';
import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui/Table';
import { formatDate, formatDaysLeft, formatMoney, formatNumber, formatPercent } from '@/lib/format';
import {
  ASSET_STATUS_LABEL,
  ASSET_TYPE_LABEL,
  CASHFLOW_STATUS_LABEL,
  CASHFLOW_TYPE_LABEL,
  RECURRENCE_LABEL,
  UNIT_LABEL,
  labelOf,
} from '@/lib/labels';
import { assertAssetAccess } from '@/lib/access';
import { requirePageUser } from '@/lib/rbac';
import { loadAssetDetail } from '@/lib/screens/asset';
import styles from './page.module.css';

/**
 * Карточка актива.
 *
 * Серверный компонент: график оценок рисуется SVG на сервере, история выплат —
 * обычная таблица. Никакого клиентского состояния, кроме кнопки «Повторить»
 * в баннере ошибки.
 *
 * Доступ проверяется дважды: страница (assertAssetAccess → notFound, чтобы не
 * раскрывать существование чужого id) и API-слой. Детский контур сюда не
 * попадает: middleware уводит role=child на /child.
 */

export const dynamic = 'force-dynamic';

export default async function AssetPage({ params }: { params: { id: string } }) {
  const user = await requirePageUser();

  try {
    await assertAssetAccess(user, params.id);
  } catch {
    notFound();
  }

  const detail = await loadAssetDetail(params.id);
  if (!detail) notFound();

  const { metrics } = detail;
  const hasValue = metrics.currentValue !== null;
  const pnlTone: 'positive' | 'negative' | 'muted' =
    metrics.unrealizedPnl === null ? 'muted' : metrics.unrealizedPnl >= 0 ? 'positive' : 'negative';
  const returnTone: 'positive' | 'negative' | 'muted' =
    metrics.totalReturnPct === null ? 'muted' : metrics.totalReturnPct >= 0 ? 'positive' : 'negative';

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
        <Link href="/dashboard">← Назад к портфелю</Link>
        <span aria-hidden>/</span>
        <span>{detail.portfolioName}</span>
      </nav>

      <header className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>{detail.name}</h1>
          <div className={styles.badges}>
            <Badge tone="accent" size="sm">
              {labelOf(ASSET_TYPE_LABEL, detail.type)}
            </Badge>
            {detail.subtype ? (
              <Badge tone="neutral" size="sm">
                {detail.subtype}
              </Badge>
            ) : null}
            <Badge tone={detail.status === 'open' ? 'success' : 'neutral'} size="sm">
              {labelOf(ASSET_STATUS_LABEL, detail.status)}
            </Badge>
            <span className={styles.mutedText}>
              {formatNumber(detail.quantity, 10)} {labelOf(UNIT_LABEL, detail.unit, detail.unit)} · с{' '}
              {formatDate(detail.openedAt)}
            </span>
          </div>
        </div>
        <div className={styles.headActions}>
          <Badge tone="neutral" size="md">
            {detail.currency}
          </Badge>
        </div>
      </header>

      <section className={styles.stats} aria-label="Показатели актива">
        <StatCard
          accent
          label="Текущая стоимость"
          value={hasValue ? formatMoney(metrics.currentValue, detail.currency) : '—'}
          hint={hasValue ? `по оценке от ${formatDate(metrics.valueDate)}` : 'нет ни одной оценки'}
          footnote={metrics.costBasis !== null ? `вложено ${formatMoney(metrics.costBasis, detail.currency)}` : undefined}
        />
        <StatCard
          label="Результат"
          value={metrics.unrealizedPnl === null ? '—' : formatMoney(metrics.unrealizedPnl, detail.currency)}
          tone={pnlTone}
          hint="стоимость минус вложенное, без учёта дохода"
        />
        <StatCard
          label="Доходность"
          value={metrics.totalReturnPct === null ? '—' : formatPercent(metrics.totalReturnPct)}
          tone={returnTone}
          hint="(стоимость + полученный доход − вложенное) / вложенное"
        />
        <StatCard
          label="Годовая доходность"
          value={metrics.currentYieldPct === null ? '—' : formatPercent(metrics.currentYieldPct)}
          hint="полученный доход к текущей стоимости — не ставка купона"
        />
      </section>

      <div className={styles.columns}>
        <div className={styles.main}>
          <Card>
            <CardHeader
              title="Динамика стоимости"
              subtitle={`${detail.chart.length} ${detail.chart.length === 1 ? 'оценка' : 'оценок'} · источник — Valuation`}
            />
            <CardBody>
              <ValuationChart points={detail.chart} currency={detail.currency} label={detail.name} />
            </CardBody>
          </Card>

          <Card padding="none">
            <CardHeader
              title="История выплат"
              subtitle={
                detail.cashflows.length > 0
                  ? `получено ${formatMoney(metrics.incomeReceived, detail.currency)} · запланировано ${formatMoney(
                      metrics.incomePlanned,
                      detail.currency,
                    )}`
                  : 'пока нет'
              }
            />
            <CardBody className={styles.tableBody}>
              {detail.cashflows.length === 0 ? (
                <EmptyState
                  compact
                  title="Выплат ещё нет"
                  description="Дивиденды, купоны и проценты появятся здесь автоматически после импорта отчёта или добавления вручную."
                  mascot="waiting"
                />
              ) : (
                <Table density="compact">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Дата</TableHeaderCell>
                      <TableHeaderCell>Тип</TableHeaderCell>
                      <TableHeaderCell align="right">Сумма</TableHeaderCell>
                      <TableHeaderCell>Статус</TableHeaderCell>
                      <TableHeaderCell className={styles.colRecurrence}>Периодичность</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detail.cashflows.map((flow) => (
                      <TableRow key={flow.id}>
                        <TableCell nowrap>
                          <span>{formatDate(flow.isReceived && flow.dateActual ? flow.dateActual : flow.dateExpected)}</span>
                          {flow.isReceived && flow.dateActual ? (
                            <span className={styles.planDate}>· план {formatDate(flow.dateExpected)}</span>
                          ) : null}
                        </TableCell>
                        <TableCell>{labelOf(CASHFLOW_TYPE_LABEL, flow.type)}</TableCell>
                        <TableCell align="right" className={flow.amount < 0 ? styles.amountNegative : styles.amount}>
                          {formatMoney(flow.amount, flow.currency)}
                        </TableCell>
                        <TableCell>
                          <Badge tone={flow.isReceived ? 'success' : 'neutral'} size="sm" dot>
                            {labelOf(CASHFLOW_STATUS_LABEL, flow.status)}
                          </Badge>
                        </TableCell>
                        <TableCell muted className={styles.colRecurrence}>
                          {labelOf(RECURRENCE_LABEL, flow.recurrence)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className={styles.aside}>
          <Card>
            <CardHeader title="Детали" />
            <CardBody>
              <dl className={styles.facts}>
                <div>
                  <dt>Количество</dt>
                  <dd>
                    {formatNumber(detail.quantity, 10)} {labelOf(UNIT_LABEL, detail.unit, detail.unit)}
                  </dd>
                </div>
                <div>
                  <dt>Портфель</dt>
                  <dd>{detail.portfolioName}</dd>
                </div>
                <div>
                  <dt>Последняя оценка</dt>
                  <dd>{formatDate(metrics.valueDate)}</dd>
                </div>
                <div>
                  <dt>Получено доходом</dt>
                  <dd>{formatMoney(metrics.incomeReceived, detail.currency)}</dd>
                </div>
                <div>
                  <dt>Запланировано</dt>
                  <dd>{formatMoney(metrics.incomePlanned, detail.currency)}</dd>
                </div>
                {detail.nextPayment ? (
                  <div>
                    <dt>Следующая выплата</dt>
                    <dd>
                      {formatMoney(detail.nextPayment.amount, detail.nextPayment.currency)} ·{' '}
                      {formatDate(detail.nextPayment.date)}
                      <span className={styles.daysLeft}> {formatDaysLeft(detail.nextPayment.date)}</span>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Комиссии" subtitle="сумма по всем оценкам" />
            <CardBody>
              <dl className={styles.facts}>
                <div>
                  <dt>Брокеру</dt>
                  <dd>{formatMoney(detail.commissions.broker, detail.currency)}</dd>
                </div>
                <div>
                  <dt>Бирже</dt>
                  <dd>{formatMoney(detail.commissions.exchange, detail.currency)}</dd>
                </div>
                <div>
                  <dt>Всего</dt>
                  <dd className={styles.total}>{formatMoney(detail.commissions.total, detail.currency)}</dd>
                </div>
              </dl>
              <p className={styles.note}>
                Комиссии не уменьшают «доходность» автоматически: у брокеров разный способ их учёта. Сверяйте с отчётом.
              </p>
              <RefreshButton label="Обновить" variant="ghost" />
            </CardBody>
          </Card>
        </aside>
      </div>

      <Disclaimer variant="card" />
    </div>
  );
}

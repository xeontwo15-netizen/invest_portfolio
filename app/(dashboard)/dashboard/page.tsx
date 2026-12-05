import Link from 'next/link';

import { Disclaimer } from '@/components/screens/Disclaimer';
import { PortfolioTable } from '@/components/screens/PortfolioTable';
import { RefreshButton } from '@/components/screens/RefreshButton';
import { StatCard } from '@/components/screens/StatCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { formatDate, formatDaysLeft, formatMoney, formatNumber, formatPercent, formatRelativeDay, plural } from '@/lib/format';
import { CASHFLOW_TYPE_LABEL, labelOf } from '@/lib/labels';
import { requirePageUser } from '@/lib/rbac';
import { loadDashboardScreen } from '@/lib/screens/dashboard';
import styles from './page.module.css';

/**
 * Главный экран — портфель целиком.
 *
 * Серверный компонент: все числа считаются на сервере, браузеру не отдаётся
 * ни Prisma, ни агрегаты. Данные приходят из loadDashboardScreen, который
 * кеширует агрегацию на 60 c (unstable_cache) — это и есть путь к «< 2 c при
 * наличии кеша».
 *
 * Три состояния экрана живут в одном дереве, а не в отдельных роутах:
 *   - пустой портфель → EmptyState с двумя CTA (добавить/импортировать);
 *   - данные на вчера  → баннер ошибки + последний удачный снимок;
 *   - всё хорошо       → цифры и таблица.
 */

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await requirePageUser();

  let screen;
  try {
    screen = await loadDashboardScreen(user.id);
  } catch (error) {
    return (
      <div className={styles.page}>
        <PageHeader title="Портфель" subtitle="Не удалось загрузить данные" />
        <ErrorState
          title="Не удалось загрузить портфель"
          description="База данных не ответила, а сохранённого снимка ещё нет. Данные не потеряны — обновите страницу через минуту."
          code={error instanceof Error ? error.message.slice(0, 160) : 'unknown'}
          retry={<RefreshButton label="Повторить загрузку" variant="primary" />}
        />
      </div>
    );
  }

  if (screen.kind === 'no-portfolio' || screen.kind === 'empty') {
    return (
      <div className={styles.page}>
        <PageHeader title="Портфель" subtitle="Пока пусто" />
        <Card>
          <CardBody>
            <EmptyState
              title="Начните с первого актива"
              description="Актив — это то, чем вы владеете: акция, облигация, вклад или квартира. Добавьте вручную или загрузите отчёт брокера — трекер разберёт его сам."
              mascot="hello"
              action={
                <Link href="/dashboard/assets" className={styles.cta}>
                  <Button variant="primary">Добавить актив</Button>
                </Link>
              }
              secondaryAction={
                <Link href="/dashboard/import" className={styles.cta}>
                  <Button variant="secondary">Импортировать отчёт</Button>
                </Link>
              }
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  const data = screen.data;
  const isEmpty = data.assets.length === 0;

  const headerSubtitle = isEmpty
    ? 'Активов пока нет'
    : `${data.portfolioName} · ${data.assets.length} ${plural(data.assets.length, ['актив', 'актива', 'активов'])}`;

  return (
    <div className={styles.page}>
      <PageHeader
        title="Портфель"
        subtitle={headerSubtitle}
        actions={
          <>
            <Link href="/dashboard/import" className={styles.cta}>
              <Button variant="secondary" size="sm">
                Импорт отчёта
              </Button>
            </Link>
            <Link href="/dashboard/assets" className={styles.cta}>
              <Button variant="primary" size="sm">
                Добавить актив
              </Button>
            </Link>
          </>
        }
      />

      {screen.kind === 'stale' ? (
        <ErrorState
          compact
          title="Показаны данные на вчера"
          description={
            <>
              Не удалось обновить цифры ({formatRelativeDay(screen.staleSince)}), показан последний удачный снимок. Он мог
              измениться, если вы вносили операции позже.
            </>
          }
          retry={<RefreshButton />}
        />
      ) : null}

      {data.currenciesMixed ? (
        <div className={styles.warning} role="status">
          <Badge tone="warning" size="sm" dot>
            разные валюты
          </Badge>
          <span>
            В портфеле активы в разных валютах. Итоги складываются как есть, без пересчёта по курсу — эта возможность в
            разработке. Сверяйтесь с валютой в строке актива.
          </span>
        </div>
      ) : null}

      <section className={styles.stats} aria-label="Ключевые цифры">
        <StatCard
          accent
          label="Стоимость портфеля"
          value={isEmpty ? '—' : formatMoney(data.totals.currentValue, data.baseCurrency)}
          hint={isEmpty ? 'Добавьте актив, чтобы увидеть сумму' : 'по последним оценкам активов'}
          footnote={data.assets.find((asset) => asset.valueDate)?.valueDate ? `оценка от ${formatDate(data.assets.find((asset) => asset.valueDate)?.valueDate ?? null)}` : 'оценок ещё нет'}
        />
        <StatCard
          label="Пассивный доход за год"
          value={formatMoney(data.passiveIncomeNextYear, data.baseCurrency)}
          hint="прогноз по запланированным выплатам на 12 месяцев вперёд"
        />
        <StatCard
          label="Доход получен"
          value={formatMoney(data.totals.incomeReceived, data.baseCurrency)}
          hint="дивиденды, купоны, аренда и проценты за всё время"
          tone="positive"
        />
        <StatCard
          label="Доходность"
          value={data.totals.totalReturnPct === null ? '—' : formatPercent(data.totals.totalReturnPct)}
          hint="средняя по активам с известной себестоимостью"
          tone={
            data.totals.totalReturnPct === null ? 'muted' : data.totals.totalReturnPct >= 0 ? 'positive' : 'negative'
          }
        />
      </section>

      <div className={styles.columns}>
        <Card padding="none" className={styles.tableCard}>
          <CardHeader
            title="Активы"
            subtitle={isEmpty ? 'Ни одного актива' : `${formatNumber(data.totals.costBasis)} ${data.baseCurrency} вложено`}
            action={
              <Link href="/dashboard/assets" className={styles.textLink}>
                Управлять
              </Link>
            }
          />
          <CardBody className={styles.tableBody}>
            {isEmpty ? (
              <EmptyState
                compact
                title="Активов пока нет"
                description="Добавьте первый актив вручную или импортируйте отчёт брокера — таблица заполнится сама."
                mascot="explain"
                action={
                  <Link href="/dashboard/assets" className={styles.cta}>
                    <Button variant="primary" size="sm">
                      Добавить актив
                    </Button>
                  </Link>
                }
              />
            ) : (
              <PortfolioTable assets={data.assets} baseCurrency={data.baseCurrency} />
            )}
          </CardBody>
        </Card>

        <aside className={styles.aside}>
          <Card>
            <CardHeader title="Ближайшая выплата" subtitle="Ближайшая запланированная выплата" />
            <CardBody>
              {data.nextPayment ? (
                <div className={styles.nextPayment}>
                  <p className={styles.nextAmount}>{formatMoney(data.nextPayment.amount, data.nextPayment.currency)}</p>
                  <p className={styles.nextMeta}>
                    {labelOf(CASHFLOW_TYPE_LABEL, data.nextPayment.type)} · {data.nextPayment.assetName}
                  </p>
                  <p className={styles.nextDate}>
                    {formatDate(data.nextPayment.date)} · {formatDaysLeft(data.nextPayment.date)}
                  </p>
                  <Link href={`/asset/${data.nextPayment.assetId}`} className={styles.textLink}>
                    Открыть актив →
                  </Link>
                </div>
              ) : (
                <p className={styles.placeholder}>
                  Запланированных выплат нет. Добавьте дивиденды или купоны в карточке актива — они появятся в календаре.
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Что дальше" subtitle="Короткие шаги" />
            <CardBody>
              <ul className={styles.quickList}>
                <li>
                  <Link href="/dashboard/calendar" className={styles.quickLink}>
                    Календарь дивидендов
                    <span>прогноз и факт по датам</span>
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard/brokers" className={styles.quickLink}>
                    Подключить брокера
                    <span>Т-Инвестиции, ALOR, Финам, БКС</span>
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard/import" className={styles.quickLink}>
                    Импорт отчёта
                    <span>Сбер, ВТБ, Альфа — CSV/Excel</span>
                  </Link>
                </li>
              </ul>
            </CardBody>
          </Card>
        </aside>
      </div>

      <p className={styles.footnote}>
        Данные обновлены {formatRelativeDay(data.computedAt)} · агрегаты кешируются на минуту, суммы считаются на лету из
        оценок и выплат.
      </p>

      <Disclaimer />
    </div>
  );
}

function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className={styles.head}>
      <div>
        <h1 className={styles.title}>{title}</h1>
        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      </div>
      {actions ? <div className={styles.headActions}>{actions}</div> : null}
    </header>
  );
}

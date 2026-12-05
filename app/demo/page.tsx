import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Table, TableBody, TableCell, TableFoot, TableFootCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui/Table';
import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { BrokerConnections } from '@/components/screens/BrokerConnections';
import { CalendarView } from '@/components/screens/CalendarView';
import { ImportWizard } from '@/components/screens/ImportWizard';
import { PortfolioTable } from '@/components/screens/PortfolioTable';
import { Quiz } from '@/components/screens/Quiz';
import { SettingsPanel } from '@/components/screens/SettingsPanel';
import { StatCard } from '@/components/screens/StatCard';
import { ValuationChart } from '@/components/screens/ValuationChart';
import { formatDate, formatMoney, formatNumber, formatPercent, plural } from '@/lib/format';
import { CASHFLOW_STATUS_LABEL, CASHFLOW_TYPE_LABEL, labelOf } from '@/lib/labels';
import {
  DEMO_ASSET_CASHFLOWS,
  DEMO_BASE_CURRENCY,
  DEMO_BROKERS,
  DEMO_CALENDAR,
  DEMO_CHART,
  DEMO_CHILD_SCREEN,
  DEMO_CHILDREN,
  DEMO_COMMISSIONS,
  DEMO_CONNECTIONS,
  DEMO_DASHBOARD,
} from '@/lib/screens/demo-data';

import styles from './page.module.css';

/**
 * Витрина продуктовых экранов на фиксированных данных (`/demo`).
 *
 * Зачем нужен отдельный маршрут: посмотреть интерфейс без PostgreSQL, без
 * входа и без импорта отчёта. Здесь те же компоненты, что и в реальных
 * страницах, тот же CSS — отличается только источник данных: константы из
 * `lib/screens/demo-data.ts` вместо запросов к БД.
 *
 * Роут открыт намеренно: он ничего не читает из базы и ничего не записывает.
 * В production его стоит закрыть (`NODE_ENV !== 'production'` в middleware).
 */
export const metadata = {
  title: 'Предпросмотр интерфейса — Invest Tracker',
  robots: { index: false, follow: false },
};

const NAV = [
  { href: '#portfolio', label: 'Портфель' },
  { href: '#asset', label: 'Актив' },
  { href: '#calendar', label: 'Календарь' },
  { href: '#import', label: 'Импорт' },
  { href: '#brokers', label: 'Брокеры' },
  { href: '#child', label: 'Детский режим' },
  { href: '#settings', label: 'Настройки' },
];

export default function DemoPage() {
  const { totals } = DEMO_DASHBOARD;

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true" />
          <span>Invest Tracker</span>
          <Badge tone="accent" variant="soft" size="sm">
            предпросмотр
          </Badge>
        </div>
        <nav className={styles.nav} aria-label="Разделы предпросмотра">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className={styles.navLink}>
              {item.label}
            </a>
          ))}
        </nav>
        <ThemeSwitcher size="sm" />
      </header>

      <main className={styles.main}>
        <section className={styles.intro}>
          <h1 className={styles.title}>Так выглядят экраны продукта</h1>
          <p className={styles.lede}>
            Живая витрина: настоящие компоненты, настоящая вёрстка, настоящие состояния — только данные
            фиксированные. База не подключена, поэтому импорт и подключение брокеров на этой странице
            не сохраняют ничего (форма покажет ошибку запроса — это ожидаемо).
          </p>
          <div className={styles.introActions}>
            <a href="#portfolio" className={styles.ctaLink}>
              Смотреть портфель
            </a>
            <Link href="/dashboard/design" className={styles.secondaryLink}>
              Компоненты дизайн-системы →
            </Link>
          </div>
        </section>

        <section id="portfolio" className={styles.section} aria-labelledby="portfolio-title">
          <header className={styles.sectionHead}>
            <h2 id="portfolio-title" className={styles.sectionTitle}>
              Портфель
            </h2>
            <p className={styles.sectionHint}>
              {DEMO_DASHBOARD.portfolioName} · {DEMO_DASHBOARD.assets.length}{' '}
              {plural(DEMO_DASHBOARD.assets.length, ['актив', 'актива', 'активов'])} · данные на 5 декабря
            </p>
          </header>

          <div className={styles.stats}>
            <StatCard
              accent
              label="Стоимость портфеля"
              value={formatMoney(totals.currentValue, DEMO_BASE_CURRENCY)}
              hint={`вложено ${formatMoney(totals.costBasis, DEMO_BASE_CURRENCY)}`}
              trend={<Badge tone="accent" variant="soft">+{formatPercent(totals.totalReturnPct)}</Badge>}
              footnote="по последним оценкам"
            />
            <StatCard
              label="Доход за год вперёд"
              value={formatMoney(DEMO_DASHBOARD.passiveIncomeNextYear, DEMO_BASE_CURRENCY)}
              hint="дивиденды и купоны по графику"
              tone="positive"
              footnote="прогноз, не гарантия"
            />
            <StatCard
              label="Получено доходов"
              value={formatMoney(totals.incomeReceived, DEMO_BASE_CURRENCY)}
              hint={`план ещё ${formatMoney(totals.incomePlanned, DEMO_BASE_CURRENCY)}`}
              footnote="за всё время"
            />
            <StatCard
              label="Ближайшая выплата"
              value={formatMoney(DEMO_DASHBOARD.nextPayment?.amount ?? 0, DEMO_BASE_CURRENCY)}
              hint={DEMO_DASHBOARD.nextPayment?.assetName}
              footnote={DEMO_DASHBOARD.nextPayment ? formatDate(DEMO_DASHBOARD.nextPayment.date) : '—'}
            />
          </div>

          <Card variant="elevated" padding="none">
            <CardHeader
              title="Активы"
              subtitle="Цена берётся из последней оценки, доходность считается на лету"
              action={
                <div className={styles.headActions}>
                  <Button variant="ghost" size="sm">Импортировать отчёт</Button>
                  <Button variant="primary" size="sm">Добавить актив</Button>
                </div>
              }
            />
            <CardBody>
              <div className={styles.tableScroll}>
                <PortfolioTable assets={DEMO_DASHBOARD.assets} baseCurrency={DEMO_BASE_CURRENCY} />
              </div>
            </CardBody>
          </Card>

          <p className={styles.note}>
            «Т-Технологии» помечены как устаревшая цена (оценка старше недели), у золота оценки нет вовсе —
            ячейка честно показывает прочерк, а не ноль.
          </p>
        </section>

        <section id="asset" className={styles.section} aria-labelledby="asset-title">
          <header className={styles.sectionHead}>
            <h2 id="asset-title" className={styles.sectionTitle}>
              Карточка актива
            </h2>
            <p className={styles.sectionHint}>Сбербанк · 120 шт · история оценок и выплат</p>
          </header>

          <div className={styles.assetGrid}>
            <Card variant="elevated" padding="md">
              <CardHeader title="Стоимость позиции" subtitle="Оценки за 12 месяцев" />
              <CardBody>
                <ValuationChart points={DEMO_CHART} currency={DEMO_BASE_CURRENCY} />
              </CardBody>
            </Card>

            <div className={styles.assetStats}>
              <StatCard label="Текущая стоимость" value={formatMoney(37560, DEMO_BASE_CURRENCY)} hint="оценка 04.12.2026" />
              <StatCard label="Доходность" value={formatPercent(18.4)} tone="positive" hint="(стоимость + доход − вложено) / вложено" />
              <StatCard label="Комиссии" value={formatMoney(DEMO_COMMISSIONS.total, DEMO_BASE_CURRENCY)} hint={`брокер ${formatMoney(DEMO_COMMISSIONS.broker, DEMO_BASE_CURRENCY)} · биржа ${formatMoney(DEMO_COMMISSIONS.exchange, DEMO_BASE_CURRENCY)}`} />
            </div>
          </div>

          <Card variant="surface" padding="none">
            <CardHeader title="История выплат" subtitle="Полученные и плановые — в одной таблице" />
            <CardBody>
              <div className={styles.tableScroll}><Table density="compact">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Дата</TableHeaderCell>
                    <TableHeaderCell>Тип</TableHeaderCell>
                    <TableHeaderCell align="right">Сумма</TableHeaderCell>
                    <TableHeaderCell>Статус</TableHeaderCell>
                    <TableHeaderCell>Комментарий</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {DEMO_ASSET_CASHFLOWS.map((flow) => (
                    <TableRow key={flow.id}>
                      <TableCell nowrap>{formatDate(flow.date)}</TableCell>
                      <TableCell>{labelOf(CASHFLOW_TYPE_LABEL, flow.type)}</TableCell>
                      <TableCell align="right">{formatMoney(flow.amount, DEMO_BASE_CURRENCY)}</TableCell>
                      <TableCell>
                        <Badge tone={flow.status === 'received' ? 'success' : 'neutral'} variant="soft" dot>
                          {labelOf(CASHFLOW_STATUS_LABEL, flow.status)}
                        </Badge>
                      </TableCell>
                      <TableCell muted>{flow.note}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFoot>
                  <TableRow>
                    <TableFootCell colSpan={2}>Всего получено</TableFootCell>
                    <TableFootCell align="right">
                      {formatMoney(3140, DEMO_BASE_CURRENCY)}
                    </TableFootCell>
                    <TableFootCell colSpan={2} />
                  </TableRow>
                </TableFoot>
              </Table></div>
            </CardBody>
          </Card>
        </section>

        <section id="calendar" className={styles.section} aria-labelledby="calendar-title">
          <header className={styles.sectionHead}>
            <h2 id="calendar-title" className={styles.sectionTitle}>
              Календарь дивидендов
            </h2>
            <p className={styles.sectionHint}>Декабрь 2026 · переключается между месяцем и списком</p>
          </header>

          <CalendarView
            data={DEMO_CALENDAR}
            prevHref="#calendar"
            nextHref="#calendar"
            todayHref="#calendar"
          />
        </section>

        <section id="import" className={styles.section} aria-labelledby="import-title">
          <header className={styles.sectionHead}>
            <h2 id="import-title" className={styles.sectionTitle}>
              Импорт отчёта
            </h2>
            <p className={styles.sectionHint}>
              Перетащите CSV, Excel или HTML из личного кабинета брокера — до 10 МБ
            </p>
          </header>

          <ImportWizard />
        </section>

        <section id="brokers" className={styles.section} aria-labelledby="brokers-title">
          <header className={styles.sectionHead}>
            <h2 id="brokers-title" className={styles.sectionTitle}>
              Подключение брокеров
            </h2>
            <p className={styles.sectionHint}>
              Слева — те, у кого есть API, справа — те, чьи отчёты разбираем файлом
            </p>
          </header>

          <BrokerConnections connections={DEMO_CONNECTIONS} available={[...DEMO_BROKERS]} />
        </section>

        <section
          id="child"
          className={`${styles.section} ${styles.gameSection}`}
          aria-labelledby="child-title"
          data-theme="game"
        >
          <header className={styles.sectionHead}>
            <h2 id="child-title" className={styles.sectionTitle}>
              Детский режим
            </h2>
            <p className={styles.sectionHint}>
              Игровая тема включается каскадом на поддерево — реальные деньги сюда не попадают
            </p>
          </header>

          <div className={styles.childGrid}>
            <Card variant="surface" padding="md" className={styles.childHero}>
              <div className={styles.childHeroRow}>
                <Mascot pose="hello" size={120} decorative />
                <div>
                  <p className={styles.childGreeting}>Привет, {DEMO_CHILD_SCREEN.childName}!</p>
                  <p className={styles.childSub}>
                    {DEMO_CHILD_SCREEN.progress.label} · звезда {DEMO_CHILD_SCREEN.progress.stars} из 5
                  </p>
                  <ProgressBar
                    value={DEMO_CHILD_SCREEN.progress.percent}
                    tone="accent"
                    label="Путь инвестора"
                    valueLabel={`${DEMO_CHILD_SCREEN.progress.percent}%`}
                  />
                </div>
              </div>
            </Card>

            <Card variant="surface" padding="md">
              <CardHeader title="Копилка" subtitle={`Цель: ${DEMO_CHILD_SCREEN.piggyBank.goalTitle}`} />
              <CardBody>
                <p className={styles.bigValue}>
                  {formatMoney(DEMO_CHILD_SCREEN.piggyBank.amount, DEMO_CHILD_SCREEN.piggyBank.currency)}
                </p>
                <ProgressBar
                  value={DEMO_CHILD_SCREEN.piggyBank.amount}
                  max={DEMO_CHILD_SCREEN.piggyBank.goalTarget}
                  tone="violet"
                  label="Накоплено"
                  valueLabel={`${Math.round(
                    (DEMO_CHILD_SCREEN.piggyBank.amount / DEMO_CHILD_SCREEN.piggyBank.goalTarget) * 100,
                  )} % от цели`}
                />
              </CardBody>
            </Card>

            <Card variant="surface" padding="md">
              <CardHeader title="Учебный вклад" subtitle={`${DEMO_CHILD_SCREEN.deposit.ratePct} % годовых`} />
              <CardBody>
                <p className={styles.bigValue}>
                  {formatMoney(DEMO_CHILD_SCREEN.deposit.amount, DEMO_CHILD_SCREEN.deposit.currency)}
                </p>
                <p className={styles.childSub}>
                  Осталось {DEMO_CHILD_SCREEN.deposit.monthsLeft}{' '}
                  {plural(DEMO_CHILD_SCREEN.deposit.monthsLeft, ['месяц', 'месяца', 'месяцев'])} — пример, не
                  банковский продукт
                </p>
              </CardBody>
            </Card>
          </div>

          <div className={styles.childGrid2}>
            <Card variant="surface" padding="none">
              <CardHeader
                title={DEMO_CHILD_SCREEN.demoPortfolio.name}
                subtitle={`${formatMoney(
                  DEMO_CHILD_SCREEN.demoPortfolio.totalValue,
                  DEMO_CHILD_SCREEN.demoPortfolio.currency,
                )} · демо-деньги`}
              />
              <CardBody>
                <div className={styles.tableScroll}><Table density="comfortable">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Что это</TableHeaderCell>
                      <TableHeaderCell align="right">Сколько</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {DEMO_CHILD_SCREEN.demoPortfolio.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <span className={styles.emoji} aria-hidden="true">
                            {item.emoji}
                          </span>{' '}
                          {item.name}
                        </TableCell>
                        <TableCell align="right">
                          {formatMoney(item.amount, DEMO_CHILD_SCREEN.demoPortfolio.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table></div>
              </CardBody>
            </Card>

            <Card variant="surface" padding="md">
              <CardHeader title="Квиз про деньги" subtitle="Три вопроса — сразу с объяснением" />
              <CardBody>
                <Quiz questions={DEMO_CHILD_SCREEN.quiz} />
              </CardBody>
            </Card>
          </div>
        </section>

        <section id="settings" className={styles.section} aria-labelledby="settings-title">
          <header className={styles.sectionHead}>
            <h2 id="settings-title" className={styles.sectionTitle}>
              Настройки
            </h2>
            <p className={styles.sectionHint}>Темы, детский аккаунт и тариф — переключатель выше работает по-настоящему</p>
          </header>

          <SettingsPanel
            children={DEMO_CHILDREN}
            canManageChildren
            plan={{
              plan: 'free',
              state: 'free',
              interval: null,
              periodEnd: null,
              graceUntil: null,
              prices: { month: 299, year: 2990 },
              payments: [],
              paymentsEnabled: false,
            }}
          />
        </section>

        <footer className={styles.footer}>
          <p>
            Это предпросмотр интерфейса на фиксированных данных. Рабочие экраны живут по адресам{' '}
            <code>/dashboard</code>, <code>/asset/[id]</code>, <code>/child</code> — им нужны PostgreSQL и вход.
          </p>
          <p className={styles.footerMeta}>
            Активов в демо: {formatNumber(DEMO_DASHBOARD.assets.length)} · тем: 3 · компонентов: 9
          </p>
        </footer>
      </main>
    </div>
  );
}

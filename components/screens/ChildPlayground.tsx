'use client';

/**
 * Денежная часть детского режима: демо-портфель, копилка, вклад.
 *
 * Всё это виртуальные деньги. Компонент получает снимок с сервера и после
 * каждого действия перезапрашивает страницу (`router.refresh()`), поэтому
 * цифры всегда приходят из базы, а не считаются дважды на клиенте.
 *
 * Важное правило: цены акций и проценты вклада приходят ТОЛЬКО с сервера —
 * ребёнок может «накликать» что угодно в devtools, но не может нарисовать
 * себе прибыль.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui/Table';
import type { DemoPortfolioView } from '@/lib/child/portfolio';
import { DEPOSIT_RATES, type DepositView, type PiggyBankView } from '@/lib/child/savings';
import { formatDate, formatMoney, formatPercent } from '@/lib/format';
import styles from './ChildPlayground.module.css';

type Props = {
  portfolio: DemoPortfolioView;
  piggyBank: PiggyBankView | null;
  deposits: DepositView[];
};

type Feedback = { kind: 'ok' | 'error'; text: string } | null;

const RATE_OPTIONS = DEPOSIT_RATES.map((rate) => ({ value: rate, label: `${rate} % годовых` }));

const TERM_OPTIONS = [3, 6, 12, 24].map((months) => ({
  value: months,
  label: months === 12 ? '1 год' : `${months} мес.`,
}));

export function ChildPlayground({ portfolio, piggyBank, deposits }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  // Демо-сделка
  const [ticker, setTicker] = useState<string>(portfolio.shop[0]?.ticker ?? 'SBER');
  const [quantity, setQuantity] = useState('1');

  // Копилка
  const [goalName, setGoalName] = useState('Велосипед');
  const [goalTarget, setGoalTarget] = useState('15000');
  const [topUp, setTopUp] = useState('500');

  // Вклад
  const [depositAmount, setDepositAmount] = useState('1000');
  const [depositTerm, setDepositTerm] = useState('12');
  const [depositRate, setDepositRate] = useState(String(DEPOSIT_RATES[2]));

  const limitReached = portfolio.tradesLeft !== null && portfolio.tradesLeft <= 0;

  async function post(url: string, body: unknown, okText: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;

      if (!response.ok) {
        setFeedback({ kind: 'error', text: payload?.error?.message ?? 'Не получилось — попробуй ещё раз' });
        return false;
      }

      setFeedback({ kind: 'ok', text: okText });
      startTransition(() => router.refresh());
      return true;
    } catch {
      setFeedback({ kind: 'error', text: 'Нет связи с сервером. Проверь интернет и повтори.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const shopPrice = portfolio.shop.find((item) => item.ticker === ticker)?.price ?? 0;
  const cost = shopPrice * (Number(quantity) || 0);

  return (
    <div className={styles.wrap}>
      {feedback ? (
        <p
          className={feedback.kind === 'ok' ? styles.feedbackOk : styles.feedbackError}
          role="status"
          aria-live="polite"
        >
          {feedback.text}
        </p>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      <Card variant="elevated">
        <CardHeader
          title="Учебный портфель"
          subtitle="Виртуальные деньги. Настоящие цены — чтобы увидеть, как растут и падают акции"
          action={
            portfolio.tradesLeft === null ? (
              <Badge tone="accent" variant="soft" size="sm">
                Без лимита
              </Badge>
            ) : (
              <Badge tone={limitReached ? 'warning' : 'neutral'} variant="soft" size="sm">
                {limitReached ? 'Лимит на сегодня' : `Сделок осталось: ${portfolio.tradesLeft}`}
              </Badge>
            )
          }
        />
        <CardBody>
          <dl className={styles.metrics}>
            <div>
              <dt>Свободные деньги</dt>
              <dd>{formatMoney(portfolio.balance, 'RUB')}</dd>
            </div>
            <div>
              <dt>В акциях</dt>
              <dd>{formatMoney(portfolio.investedValue, 'RUB')}</dd>
            </div>
            <div>
              <dt>Всего</dt>
              <dd>{formatMoney(portfolio.totalValue, 'RUB')}</dd>
            </div>
            <div>
              <dt>Результат</dt>
              <dd className={portfolio.totalProfit >= 0 ? styles.positive : styles.negative}>
                {formatMoney(portfolio.totalProfit, 'RUB')} ({formatPercent(portfolio.totalProfitPercent, 1)})
              </dd>
            </div>
          </dl>

          <p className={styles.priceSource}>
            {portfolio.quotes.source === 'moex'
              ? `Цены с Московской биржи, ${formatDate(portfolio.quotes.asOf)}`
              : 'Биржа недоступна — показываем учебные цены-заглушки'}
            {portfolio.quotes.mixed ? ' (часть цен учебные)' : ''}
          </p>

          {portfolio.assets.length === 0 ? (
            <EmptyState
              mascot="explain"
              title="Пока пусто"
              description="Купи первую акцию — увидишь, как меняется её цена."
              compact
            />
          ) : (
            <Table density="comfortable">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Акция</TableHeaderCell>
                  <TableHeaderCell align="right">Штук</TableHeaderCell>
                  <TableHeaderCell align="right">Купил по</TableHeaderCell>
                  <TableHeaderCell align="right">Сейчас</TableHeaderCell>
                  <TableHeaderCell align="right">Стоимость</TableHeaderCell>
                  <TableHeaderCell align="right">Прибыль</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {portfolio.assets.map((asset) => (
                  <TableRow key={asset.id}>
                    <TableCell>
                      <span className={styles.assetName}>{asset.name}</span>
                    </TableCell>
                    <TableCell align="right">{asset.quantity}</TableCell>
                    <TableCell align="right" muted>
                      {formatMoney(asset.buyPrice, 'RUB')}
                    </TableCell>
                    <TableCell align="right">{formatMoney(asset.currentPrice, 'RUB')}</TableCell>
                    <TableCell align="right">{formatMoney(asset.value, 'RUB')}</TableCell>
                    <TableCell align="right" className={asset.profit >= 0 ? styles.positive : styles.negative}>
                      {formatMoney(asset.profit, 'RUB')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Акция</span>
              <select className={styles.input} value={ticker} onChange={(event) => setTicker(event.target.value)}>
                {portfolio.shop.map((item) => (
                  <option key={item.ticker} value={item.ticker}>
                    {item.name} — {formatMoney(item.price, 'RUB')}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Сколько штук</span>
              <input
                className={styles.input}
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </label>

            <div className={styles.formActions}>
              <Button
                variant="primary"
                disabled={busy || pending || limitReached}
                onClick={() =>
                  void post('/api/child/portfolio', { ticker, side: 'buy', quantity: Number(quantity) }, 'Купили!')
                }
              >
                Купить {cost > 0 ? `за ${formatMoney(cost, 'RUB')}` : ''}
              </Button>
            </div>
          </div>

          {limitReached ? (
            <p className={styles.hint}>
              На бесплатном тарифе — {portfolio.tradesLimit} сделки. Все курсы и неограниченные сделки открываются на
              тарифе «Семейный».
            </p>
          ) : null}
        </CardBody>
      </Card>

      {/* ---------------------------------------------------------------- */}
      <Card variant="elevated">
        <CardHeader title="Копилка" subtitle="Откладывай виртуальные деньги на цель и смотри, как она приближается" />
        <CardBody>
          {piggyBank ? (
            <>
              <p className={styles.bigValue}>{formatMoney(piggyBank.currentAmount, 'RUB')}</p>
              <ProgressBar
                value={piggyBank.percent}
                max={100}
                tone="accent"
                size="lg"
                label={`Цель: ${piggyBank.goalName}`}
                valueLabel={`${formatMoney(piggyBank.targetAmount, 'RUB')} · ${piggyBank.percent}%`}
              />
              <p className={styles.hint}>
                Осталось {formatMoney(piggyBank.remaining, 'RUB')}
                {piggyBank.deadline
                  ? ` · срок ${formatDate(piggyBank.deadline)}${
                      piggyBank.daysLeft !== null ? ` (${piggyBank.daysLeft} дн.)` : ''
                    }`
                  : ''}
              </p>

              <div className={styles.form}>
                <label className={styles.field}>
                  <span className={styles.label}>Положить в копилку</span>
                  <input
                    className={styles.input}
                    inputMode="decimal"
                    value={topUp}
                    onChange={(event) => setTopUp(event.target.value)}
                  />
                </label>
                <div className={styles.formActions}>
                  <Button
                    variant="secondary"
                    disabled={busy || pending}
                    onClick={() => void post('/api/child/piggy-bank', { amount: Number(topUp) }, 'В копилке прибавилось')}
                  >
                    Отложить
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <p className={styles.hint}>Цели пока нет — придумай, на что копишь, и начни.</p>
          )}

          <div className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Цель</span>
              <input className={styles.input} value={goalName} onChange={(event) => setGoalName(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Сколько нужно</span>
              <input
                className={styles.input}
                inputMode="decimal"
                value={goalTarget}
                onChange={(event) => setGoalTarget(event.target.value)}
              />
            </label>
            <div className={styles.formActions}>
              <Button
                variant="ghost"
                disabled={busy || pending}
                onClick={() =>
                  void post(
                    '/api/child/piggy-bank',
                    { goalName, targetAmount: Number(goalTarget) },
                    'Цель сохранена',
                  )
                }
              >
                {piggyBank ? 'Изменить цель' : 'Поставить цель'}
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* ---------------------------------------------------------------- */}
      <Card variant="elevated">
        <CardHeader title="Учебный вклад" subtitle="Банк платит проценты — вот почему деньги во вкладе растут" />
        <CardBody>
          <p className={styles.hint}>
            Калькулятор сложного процента: проценты прибавляются каждый месяц и тоже начинают зарабатывать.
          </p>

          <div className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Сумма</span>
              <input
                className={styles.input}
                inputMode="decimal"
                value={depositAmount}
                onChange={(event) => setDepositAmount(event.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Срок</span>
              <select
                className={styles.input}
                value={depositTerm}
                onChange={(event) => setDepositTerm(event.target.value)}
              >
                {TERM_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Ставка</span>
              <select
                className={styles.input}
                value={depositRate}
                onChange={(event) => setDepositRate(event.target.value)}
              >
                {RATE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.formActions}>
              <Button
                variant="primary"
                disabled={busy || pending}
                onClick={() =>
                  void post(
                    '/api/child/deposit',
                    {
                      amount: Number(depositAmount),
                      termMonths: Number(depositTerm),
                      ratePercent: Number(depositRate),
                    },
                    'Вклад открыт',
                  )
                }
              >
                Открыть вклад
              </Button>
            </div>
          </div>

          {deposits.length === 0 ? (
            <EmptyState mascot="explain" title="Вкладов пока нет" description="Открой первый — увидишь, как капают проценты." compact />
          ) : (
            <ul className={styles.deposits}>
              {deposits.map((deposit) => (
                <li key={deposit.id} className={styles.depositRow}>
                  <div>
                    <strong>{formatMoney(deposit.amount, 'RUB')}</strong>
                    <span className={styles.depositMeta}>
                      {deposit.ratePercent}% · {deposit.termMonths} мес. · открыт {formatDate(deposit.openedAt)}
                    </span>
                  </div>
                  <div className={styles.depositRight}>
                    <span className={styles.depositNow}>{formatMoney(deposit.currentAmount, 'RUB')}</span>
                    <span className={styles.depositMeta}>
                      к концу срока {formatMoney(deposit.finalAmount, 'RUB')} (+{formatMoney(deposit.interest, 'RUB')})
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

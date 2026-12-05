import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Mascot } from '@/components/ui/Mascot';
import { getPiggyBank, listDeposits } from '@/lib/child/savings';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import { formatDate, formatMoney } from '@/lib/format';
import styles from './page.module.css';

/**
 * Копилка и вклады ребёнка — отдельной страницей, потому что это «цели»,
 * а не ежедневный портфель. Изменять цель и открывать вклад можно на главной
 * странице детского режима (`/child`), здесь — только состояние.
 */

export const dynamic = 'force-dynamic';

export default async function ChildGoalsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let childId: string;
  try {
    childId = await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

  const [piggyBank, deposits] = await Promise.all([getPiggyBank(childId), listDeposits(childId)]);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>Копилка и вклады</h1>
        <p className={styles.subtitle}>
          Виртуальные деньги: откладывать, ставить цель и смотреть, как работают проценты.
        </p>
      </header>

      <Card variant="elevated">
        <CardHeader
          title="Копилка"
          subtitle={piggyBank ? piggyBank.goalName : 'Цель пока не выбрана'}
          action={<Mascot pose="success" size={52} decorative />}
        />
        <CardBody>
          {piggyBank ? (
            <>
              <p className={styles.value}>{formatMoney(piggyBank.currentAmount, 'RUB')}</p>
              <ProgressBar
                value={piggyBank.percent}
                max={100}
                tone="accent"
                size="lg"
                label={`Цель: ${formatMoney(piggyBank.targetAmount, 'RUB')}`}
                valueLabel={`${piggyBank.percent}%`}
              />
              <p className={styles.hint}>
                Осталось {formatMoney(piggyBank.remaining, 'RUB')}
                {piggyBank.deadline ? ` · срок ${formatDate(piggyBank.deadline)}` : ''}
              </p>
            </>
          ) : (
            <EmptyState
              mascot="explain"
              title="Ещё нет цели"
              description="Придумай, на что копишь — например, на велосипед или конструктор."
              action={
                <Link href="/child" className={styles.link}>
                  Поставить цель
                </Link>
              }
            />
          )}
        </CardBody>
      </Card>

      <Card variant="elevated">
        <CardHeader title="Вклады" subtitle="Проценты капают каждый месяц — и тоже начинают работать" />
        <CardBody>
          {deposits.length === 0 ? (
            <EmptyState
              mascot="explain"
              title="Вкладов пока нет"
              description="Открой первый вклад на главной странице — увидишь, сколько получится к концу срока."
              action={
                <Link href="/child" className={styles.link}>
                  Открыть вклад
                </Link>
              }
            />
          ) : (
            <ul className={styles.list}>
              {deposits.map((deposit) => (
                <li key={deposit.id} className={styles.row}>
                  <div>
                    <strong>{formatMoney(deposit.amount, 'RUB')}</strong>
                    <span className={styles.meta}>
                      {deposit.ratePercent}% · {deposit.termMonths} мес. · открыт {formatDate(deposit.openedAt)}
                    </span>
                  </div>
                  <div className={styles.right}>
                    <span className={styles.now}>{formatMoney(deposit.currentAmount, 'RUB')}</span>
                    <span className={styles.meta}>
                      к концу срока {formatMoney(deposit.finalAmount, 'RUB')}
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

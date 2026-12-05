import { redirect } from 'next/navigation';

import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui/Table';
import { Quiz } from '@/components/screens/Quiz';
import { loadChildScreen } from '@/lib/screens/child';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import { formatMoney, formatPercent } from '@/lib/format';
import styles from './page.module.css';

/**
 * Детский режим.
 *
 * Игрушечные деньги, никаких реальных счетов: суммы приходят из
 * lib/screens/child.ts как демо-данные, ребёнок не может ничего «потратить».
 * Привязка проверяется в layout и повторно здесь — страницу можно запросить
 * напрямую, минуя layout-переход.
 */

export const dynamic = 'force-dynamic';

export default async function ChildPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let childId: string;
  try {
    childId = await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

  const data = await loadChildScreen(childId);
  if (!data) redirect('/dashboard?error=no_child_data');

  const { piggyBank, deposit, demoPortfolio, quiz, progress } = data;
  const goalPercent = Math.min(100, Math.round((piggyBank.amount / piggyBank.goalTarget) * 100));

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <Mascot pose="hello" size={112} />
        <div className={styles.heroText}>
          <h1 className={styles.heroTitle}>Привет{data.childName ? `, ${data.childName}` : ''}! Я Мия</h1>
          <p className={styles.heroLead}>
            Здесь всё понарошку, как в игре: копилка, вклад и акции. Никаких настоящих денег — только тренировка. Давай
            разберёмся, откуда берутся деньги.
          </p>
          <div className={styles.stars} aria-label={`Звёзд: ${progress.stars} из ${progress.total}`}>
            {Array.from({ length: progress.total }).map((_, index) => (
              <span key={index} className={index < progress.stars ? styles.starOn : styles.starOff} aria-hidden>
                ★
              </span>
            ))}
            <span className={styles.starsText}>{progress.label}</span>
          </div>
        </div>
      </section>

      <div className={styles.grid}>
        <Card variant="elevated">
          <CardHeader title="Копилка" subtitle={piggyBank.goalTitle} />
          <CardBody>
            <p className={styles.bigValue}>{formatMoney(piggyBank.amount, piggyBank.currency)}</p>
            <ProgressBar
              value={goalPercent}
              max={100}
              tone="accent"
              size="lg"
              label="Цель копилки"
              valueLabel={`${goalPercent}% цели`}
            />
            <p className={styles.cardHint}>
              Осталось {formatMoney(piggyBank.goalTarget - piggyBank.amount, piggyBank.currency)} — и цель твоя!
            </p>
          </CardBody>
        </Card>

        <Card variant="elevated">
          <CardHeader title="Вклад" subtitle="Деньги лежат в банке и потихоньку растут" />
          <CardBody>
            <p className={styles.bigValue}>{formatMoney(deposit.amount, deposit.currency)}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Процент</dt>
                <dd>{formatPercent(deposit.ratePct, 1)} в год</dd>
              </div>
              <div>
                <dt>Осталось</dt>
                <dd>{deposit.monthsLeft} мес.</dd>
              </div>
            </dl>
            <p className={styles.cardHint}>Вклад — это когда ты даёшь банку деньги в долг, а он платит проценты.</p>
          </CardBody>
        </Card>
      </div>

      <Card variant="elevated" padding="none">
        <CardHeader
          title="Демо-портфель"
          subtitle={`Всего ${formatMoney(demoPortfolio.totalValue, demoPortfolio.currency)} — три понятных примера`}
        />
        <CardBody className={styles.tableBody}>
          <Table density="comfortable">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Что это</TableHeaderCell>
                <TableHeaderCell>Тип</TableHeaderCell>
                <TableHeaderCell align="right">Сколько</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {demoPortfolio.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <span className={styles.itemName}>
                      <span aria-hidden>{item.emoji}</span> {item.name}
                    </span>
                  </TableCell>
                  <TableCell muted>{item.kind}</TableCell>
                  <TableCell align="right">{formatMoney(item.amount, demoPortfolio.currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardBody>
      </Card>

      <Card variant="elevated">
        <CardHeader title="Мини-квиз" subtitle="Три вопроса — и ты знаешь больше, чем вчера" />
        <CardBody>
          <Quiz questions={quiz} recordUrl="/api/child-progress" lessonId="money-basics" />
        </CardBody>
      </Card>

      <p className={styles.disclaimer}>
        Детский режим — это тренажёр. Настоящие деньги, брокерские счета и вклады доступны только в аккаунте взрослого.
      </p>
    </div>
  );
}

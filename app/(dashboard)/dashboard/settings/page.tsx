import Link from 'next/link';

import { SettingsPanel, type ChildAccount } from '@/components/screens/SettingsPanel';
import type { PaymentRow } from '@/components/screens/PlanPicker';
import { prisma } from '@/lib/prisma';
import { pointsFor } from '@/lib/child/progress';
import { PLAN_PRICES } from '@/lib/plans';
import { yookassaConfigured } from '@/lib/payments/yookassa';
import { getPlanState } from '@/lib/subscriptions';
import { requirePageUser } from '@/lib/rbac';
import styles from './page.module.css';

/**
 * Настройки.
 *
 * Сервер собирает то, что нельзя показать без БД: список детских аккаунтов,
 * состояние тарифа и последние платежи. Сам переключатель темы, формы и выбор
 * тарифа — в клиентских SettingsPanel и PlanPicker.
 *
 * Тариф считает `getPlanState` (тот же код, что и лимиты в API): UI не
 * додумывает, активен ли Pro — иначе кнопки и 403 разъезжались бы.
 */

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await requirePageUser();
  const canManageChildren = user.role === 'parent' || user.role === 'admin';

  const [rows, planState, payments] = await Promise.all([
    canManageChildren
      ? prisma.user.findMany({
          where: user.role === 'admin' ? { role: 'child' } : { role: 'child', parentId: user.id },
          select: {
            id: true,
            name: true,
            email: true,
            createdAt: true,
            // Родитель видит прогресс обучения ребёнка: пройденные уровни курсов,
            // баллы и бейджи. Реальные суммы сюда не попадают по определению
            // таблиц детского режима (course_progress знает только оценки).
            childProgress: {
              select: { score: true, total: true, completedAt: true, updatedAt: true },
              orderBy: { updatedAt: 'desc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
    getPlanState(user.id),
    prisma.payment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        amount: true,
        status: true,
        description: true,
        paidAt: true,
        methodTitle: true,
      },
    }),
  ]);

  const children: ChildAccount[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
    progress: {
      lessons: row.childProgress.filter((item) => item.completedAt !== null).length,
      points: row.childProgress.reduce((sum, item) => sum + pointsFor(item.score, item.total), 0),
      badges: row.childProgress.filter((item) => item.completedAt !== null && item.score === item.total).length,
      lastActivityAt: row.childProgress[0]?.updatedAt.toISOString() ?? null,
    },
  }));

  const paymentRows: PaymentRow[] = payments.map((payment) => ({
    id: payment.id,
    amount: Number(payment.amount),
    status: payment.status,
    description: payment.description,
    paidAt: payment.paidAt?.toISOString() ?? null,
    methodTitle: payment.methodTitle,
  }));

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Настройки</h1>
          <p className={styles.subtitle}>
            Оформление, доступ ребёнка и тариф. Здесь нет ничего про деньги — только про то, как приложением
            пользоваться.
          </p>
        </div>
        <Link href="/dashboard" className={styles.backLink}>
          ← К портфелю
        </Link>
      </header>

      <SettingsPanel
        children={children}
        canManageChildren={canManageChildren}
        plan={{
          plan: planState.plan,
          state: planState.state,
          interval: planState.interval,
          periodEnd: planState.periodEnd?.toISOString() ?? null,
          graceUntil: planState.graceUntil?.toISOString() ?? null,
          prices: PLAN_PRICES,
          payments: paymentRows,
          paymentsEnabled: yookassaConfigured(),
        }}
      />
    </div>
  );
}

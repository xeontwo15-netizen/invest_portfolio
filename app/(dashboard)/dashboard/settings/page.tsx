import Link from 'next/link';

import { SettingsPanel, type ChildAccount } from '@/components/screens/SettingsPanel';
import { prisma } from '@/lib/prisma';
import { pointsFor } from '@/lib/child/progress';
import { requirePageUser } from '@/lib/rbac';
import styles from './page.module.css';

/**
 * Настройки.
 *
 * Сервер собирает то, что нельзя показать без БД: список детских аккаунтов и
 * признак «может управлять» (только parent/admin). Сам переключатель темы и
 * формы — в клиентском SettingsPanel.
 *
 * Тарифы — статический список MVP: ЮKassa подключается в отдельном этапе,
 * поэтому «Семейный» и «Про» честно помечены «скоро», а не продаются.
 */

export const dynamic = 'force-dynamic';

const TARIFFS = [
  {
    name: 'Бесплатный',
    price: '0 ₽',
    features: ['1 портфель', 'Импорт отчётов', 'Детский режим', 'Календарь выплат'],
    current: true,
    available: true,
  },
  {
    name: 'Семейный',
    price: '299 ₽/мес',
    features: ['До 5 портфелей', 'Живые API брокеров', 'До 3 детей', 'Экспорт в Excel'],
    current: false,
    available: false,
  },
  {
    name: 'Про',
    price: '790 ₽/мес',
    features: ['Неограниченно портфелей', 'Налоговый отчёт', 'Цели и план', 'Приоритетная поддержка'],
    current: false,
    available: false,
  },
];

export default async function SettingsPage() {
  const user = await requirePageUser();
  const canManageChildren = user.role === 'parent' || user.role === 'admin';

  const rows = canManageChildren
    ? await prisma.user.findMany({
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
    : [];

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

      <SettingsPanel children={children} canManageChildren={canManageChildren} tariff={TARIFFS} />
    </div>
  );
}

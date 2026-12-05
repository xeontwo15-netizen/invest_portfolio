import Link from 'next/link';

import { CalendarView } from '@/components/screens/CalendarView';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { requirePageUser } from '@/lib/rbac';
import { loadCalendar } from '@/lib/screens/calendar';
import styles from './page.module.css';

/**
 * Календарь дивидендов.
 *
 * Месяц — параметр URL, а не состояние клиента: ссылку «мой август» можно
 * отправить, закладка открывает тот же месяц, а сервер заново считает окно.
 * Данные — только доходные Cashflow (дивиденды, купоны, рента, проценты).
 */

export const dynamic = 'force-dynamic';

type SearchParams = { year?: string; month?: string };

function resolvePeriod(searchParams: SearchParams): { year: number; month: number } {
  const now = new Date();
  const year = Number(searchParams.year);
  const month = Number(searchParams.month);
  const validYear = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const validMonth = Number.isInteger(month) && month >= 1 && month <= 12;
  return {
    year: validYear ? year : now.getFullYear(),
    month: validMonth ? month : now.getMonth() + 1,
  };
}

function monthHref(year: number, month: number): string {
  return `/dashboard/calendar?year=${year}&month=${month}`;
}

export default async function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const { year, month } = resolvePeriod(searchParams);
  const data = await loadCalendar(user.id, year, month);

  const prevMonth = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const nextMonth = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const today = new Date();

  if (!data) {
    return (
      <div className={styles.page}>
        <header className={styles.head}>
          <h1 className={styles.title}>Календарь выплат</h1>
        </header>
        <EmptyState
          title="Сначала нужен портфель"
          description="Календарь строится из активов и их выплат. Добавьте хотя бы один актив — и даты дивидендов появятся здесь."
          mascot="waiting"
          action={
            <Link href="/dashboard/assets">
              <Button variant="primary">Добавить актив</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Календарь выплат</h1>
          <p className={styles.subtitle}>
            Дивиденды, купоны и проценты: что уже пришло, а что ожидается. Прогноз — по датам из отчётов брокеров и
            календаря эмитентов.
          </p>
        </div>
        <Link href="/dashboard" className={styles.backLink}>
          ← К портфелю
        </Link>
      </header>

      <CalendarView
        data={data}
        prevHref={monthHref(prevMonth.year, prevMonth.month)}
        nextHref={monthHref(nextMonth.year, nextMonth.month)}
        todayHref={monthHref(today.getFullYear(), today.getMonth() + 1)}
      />
    </div>
  );
}

import Link from 'next/link';

import { APP_NAME } from '@/lib/constants';
import styles from './layout.module.css';

/**
 * Контур входа: центрированная карточка, без сайдбара и навигации.
 *
 * Ссылка «На главную» осталась — но в карточке, а не отдельной строкой над
 * формой: на мобильном это экономит вертикаль под клавиатуру.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.shell}>
      <div className={styles.card}>
        <p className={styles.back}>
          <Link href="/">← На главную</Link>
        </p>
        {children}
        <p className={styles.footer}>{APP_NAME}: учёт портфеля, не брокер</p>
      </div>
    </main>
  );
}

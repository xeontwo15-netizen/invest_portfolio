import Link from 'next/link';

import { ImportWizard } from '@/components/screens/ImportWizard';
import styles from './page.module.css';

/**
 * Импорт отчёта — обёртка-страница.
 *
 * Серверный компонент без данных: вся работа (файл, маппинг, запись) — в
 * клиентском ImportWizard. Страница нужна, чтобы дать заголовок, навигацию и
 * инструкцию, а сам визард оставался переиспользуемым (его же можно встроить
 * в онбординг).
 */

export const dynamic = 'force-dynamic';

export default function ImportPage() {
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Импорт отчёта</h1>
          <p className={styles.subtitle}>
            Брокерский отчёт → активы, оценки и выплаты. Показываем, что распознали, до записи в портфель.
          </p>
        </div>
        <Link href="/dashboard" className={styles.backLink}>
          ← К портфелю
        </Link>
      </header>

      <ImportWizard />

      <section className={styles.tips} aria-label="Подсказки по отчётам">
        <h2 className={styles.tipsTitle}>Если файл не разбирается</h2>
        <ul className={styles.tipsList}>
          <li>
            <strong>Сбер Инвестиции</strong> — отчёт «Оценка портфеля» или «Отчёт о сделках и выплатах» в формате Excel
            из личного кабинета.
          </li>
          <li>
            <strong>ВТБ Мои Инвестиции</strong> — выгрузка CSV/Excel. Часто в windows-1251 и с «;» — обе кодировки
            определяются автоматически.
          </li>
          <li>
            <strong>Альфа-Инвестиции</strong> — Excel или HTML-отчёт из ЛК. AlfaDirect API в вебе не используется.
          </li>
          <li>
            Разделитель и кодировку можно не менять: если заголовки распознаны частично, поправьте колонки на шаге
            «Колонки» — разбор повторится по вашей схеме.
          </li>
        </ul>
      </section>
    </div>
  );
}

import { Skeleton } from '@/components/ui/Skeleton';
import { Table, TableBody, TableHead, TableHeaderCell, TableLoadingRows, TableRow } from '@/components/ui/Table';
import styles from './page.module.css';

/**
 * Скелетон главного экрана.
 *
 * Причина отдельного файла: Next показывает loading.tsx мгновенно при
 * навигации, ещё до ответа сервера. Скелетон повторяет сетку реального экрана —
 * иначе контент «прыгает» при подстановке (CLS).
 */
export default function DashboardLoading() {
  return (
    <div className={styles.page} aria-busy="true" aria-live="polite">
      <header className={styles.head}>
        <div>
          <Skeleton variant="title" width={220} />
          <div style={{ marginTop: 8 }}>
            <Skeleton variant="text" width={260} />
          </div>
        </div>
        <div className={styles.headActions}>
          <Skeleton variant="rect" width={140} height={36} />
          <Skeleton variant="rect" width={150} height={36} />
        </div>
      </header>

      <span className="visually-hidden">Загружаем портфель…</span>

      <section className={styles.stats}>
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: 'var(--space-5)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-surface)',
            }}
          >
            <Skeleton variant="text" width="55%" />
            <Skeleton variant="rect" width="70%" height={30} />
            <Skeleton variant="text" width="80%" />
          </div>
        ))}
      </section>

      <div className={styles.columns}>
        <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-surface)', padding: 'var(--space-4)' }}>
          <Skeleton variant="text" width={140} />
          <div style={{ marginTop: 16 }}>
            <Table density="compact">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Актив</TableHeaderCell>
                  <TableHeaderCell align="right">Стоимость</TableHeaderCell>
                  <TableHeaderCell align="right">Доходность</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                <TableLoadingRows rows={6} columns={3} />
              </TableBody>
            </Table>
          </div>
        </div>

        <aside className={styles.aside}>
          {Array.from({ length: 2 }).map((_, index) => (
            <div
              key={index}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-surface)',
                padding: 'var(--space-4)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <Skeleton variant="text" width="50%" />
              <Skeleton variant="rect" width="65%" height={28} />
              <Skeleton variant="text" width="85%" />
              <Skeleton variant="text" width="40%" />
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}

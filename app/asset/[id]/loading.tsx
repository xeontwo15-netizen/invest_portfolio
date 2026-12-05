import { Skeleton } from '@/components/ui/Skeleton';
import styles from './page.module.css';

export default function AssetLoading() {
  return (
    <div className={styles.page} aria-busy="true" aria-live="polite">
      <Skeleton variant="text" width={180} />
      <div>
        <Skeleton variant="title" width={280} />
      </div>
      <span className="visually-hidden">Загружаем актив…</span>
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
            <Skeleton variant="rect" width="70%" height={28} />
            <Skeleton variant="text" width="85%" />
          </div>
        ))}
      </section>
      <div className={styles.columns}>
        <div className={styles.main}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-surface)', padding: 'var(--space-4)' }}>
            <Skeleton variant="text" width={160} />
            <div style={{ marginTop: 16 }}>
              <Skeleton variant="rect" width="100%" height={220} />
            </div>
          </div>
          <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-surface)', padding: 'var(--space-4)' }}>
            <Skeleton variant="text" width={140} />
            <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} variant="text" width={`${70 + index * 5}%`} />
              ))}
            </div>
          </div>
        </div>
        <aside className={styles.aside}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-surface)', padding: 'var(--space-4)', display: 'grid', gap: 12 }}>
            <Skeleton variant="text" width="50%" />
            <Skeleton variant="text" width="80%" />
            <Skeleton variant="text" width="65%" />
          </div>
        </aside>
      </div>
    </div>
  );
}

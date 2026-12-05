import { Skeleton } from '@/components/ui/Skeleton';

/**
 * Загрузка раздела брокеров: карточки подключений вместо списка.
 *
 * Скелетон повторяет реальную сетку (3 карточки в ряд → 1 на мобильном),
 * иначе при подстановке данных прыгает высота и дёргается скролл.
 */
export default function BrokersLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <Skeleton variant="title" width={240} />
      <div style={{ marginTop: 8 }}>
        <Skeleton variant="text" width={320} />
      </div>

      <span className="visually-hidden">Загружаем подключения брокеров…</span>

      <div
        style={{
          display: 'grid',
          gap: 'var(--space-4)',
          marginTop: 'var(--space-6)',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
        }}
      >
        {[0, 1, 2].map((row) => (
          <div key={row} style={{ display: 'grid', gap: 'var(--space-2)' }}>
            <Skeleton variant="rect" height={22} width="55%" />
            <Skeleton variant="text" lines={2} />
            <Skeleton variant="rect" height={34} width={140} />
          </div>
        ))}
      </div>
    </div>
  );
}

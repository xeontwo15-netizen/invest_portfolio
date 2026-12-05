'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';

export default function AssetError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      title="Не удалось открыть актив"
      description="Оценки и выплаты сохранены. Попробуйте ещё раз — если ошибка повторяется, вернитесь к портфелю."
      code={error.digest ?? error.name}
      details={error.message}
      retry={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="primary" onClick={reset}>
            Повторить
          </Button>
          <Link href="/dashboard">
            <Button variant="secondary">К портфелю</Button>
          </Link>
        </div>
      }
    />
  );
}

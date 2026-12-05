'use client';

import { ErrorState } from '@/components/ui/ErrorState';
import { Button } from '@/components/ui/Button';

/**
 * Граница ошибок главного экрана.
 *
 * Ловит неожиданный сбой рендера (необработанное исключение), когда странице
 * нечем ответить даже снимком «на вчера». Основной сценарий недоступности БД
 * обрабатывается в page.tsx — здесь последняя линия обороны.
 */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      title="Не удалось показать портфель"
      description="Активы и выплаты не потеряны — это ошибка отображения. Нажмите «Повторить», если не помогло, обновите страницу целиком."
      code={error.digest ?? error.name}
      details={[error.message, error.stack].filter(Boolean).join('\n\n')}
      retry={
        <Button variant="primary" onClick={reset}>
          Повторить
        </Button>
      }
    />
  );
}

'use client';

import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';

/**
 * Граница ошибок раздела брокеров.
 *
 * Здесь падение вероятнее, чем на других экранах: внешние API отвечают
 * таймаутами и 5xx. Пользователю важно понять, что его токен и подключение
 * целы, а сломался только показ списка.
 */
export default function BrokersError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      title="Не удалось загрузить подключения"
      description="Подключения и токены не потеряны — ошибка только в отображении списка. Повторите запрос; если не помогло, вернитесь на обзор."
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

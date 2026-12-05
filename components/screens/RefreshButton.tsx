'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/Button';

/**
 * «Повторить» = router.refresh(), а не полная перезагрузка.
 *
 * Почему клиентский компонент: только браузер умеет повторить серверный рендер
 * без потери состояния страницы (скролл, открытые <details>). Данные при этом
 * перечитываются заново — unstable_cache отдаёт кеш, если он ещё жив, поэтому
 * повтор безопасен и быстрый.
 */
export function RefreshButton({
  label = 'Повторить',
  variant = 'secondary',
  size = 'sm',
}: {
  label?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      variant={variant}
      size={size}
      loading={isPending}
      loadingText="Обновляем…"
      onClick={() => startTransition(() => router.refresh())}
    >
      {label}
    </Button>
  );
}

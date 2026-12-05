import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

/**
 * 404 внутри рабочей области: сайдбар и шапка остаются на месте —
 * человек не «вываливается» из продукта, а видит, что адрес не тот.
 */
export default function DashboardNotFound() {
  return (
    <EmptyState
      mascot="waiting"
      title="Такой страницы нет"
      description="Возможно, ссылка устарела или портфель был удалён. Вернитесь на обзор — там всегда актуальные данные."
      action={
        <Button href="/dashboard" variant="primary">
          На обзор
        </Button>
      }
      secondaryAction={
        <Button href="/dashboard/settings" variant="secondary">
          Настройки
        </Button>
      }
    />
  );
}

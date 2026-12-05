import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

/**
 * Неизвестный брокер в адресе. Список из `lib/brokers/catalog.ts` — единственный
 * источник правды: если код брокера не поддержан, это не «ошибка сервера».
 */
export default function BrokersNotFound() {
  return (
    <EmptyState
      mascot="error"
      title="Такого брокера нет в списке"
      description="Мы работаем с теми, чьи API открыты официально, и с парсерами отчётов. Возможно, код брокера изменился."
      action={
        <Button href="/dashboard/brokers" variant="primary">
          К списку брокеров
        </Button>
      }
      secondaryAction={
        <Button href="/dashboard/import" variant="secondary">
          Импортировать отчёт
        </Button>
      }
    />
  );
}

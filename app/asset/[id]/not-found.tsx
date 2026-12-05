import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';

/**
 * 404 карточки актива.
 *
 * Страница намеренно отвечает «не найдено» и на чужой актив: иначе по разнице
 * ответов (403 против 404) можно перебором узнать, какие id существуют.
 */
export default function AssetNotFound() {
  return (
    <EmptyState
      title="Актив не найден"
      description="Возможно, он был закрыт или ссылка устарела. Все актуальные позиции — в портфеле."
      mascot="explain"
      action={
        <Link href="/dashboard">
          <Button variant="primary">Вернуться в портфель</Button>
        </Link>
      }
    />
  );
}

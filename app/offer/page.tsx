import type { Metadata } from 'next';

import { LegalPage } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Публичная оферта подписки',
  alternates: { canonical: '/legal/offer' },
};

/**
 * Короткий адрес: сюда ведут ссылки из форм и писем. Полный текст и версия —
 * в lib/legal/documents.ts, тот же документ отдаётся на /legal/offer.
 */
export default function Page() {
  return <LegalPage slug="offer" />;
}
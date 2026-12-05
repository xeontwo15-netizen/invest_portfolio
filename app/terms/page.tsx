import type { Metadata } from 'next';

import { LegalPage } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Пользовательское соглашение',
  alternates: { canonical: '/legal/terms' },
};

/**
 * Короткий адрес: сюда ведут ссылки из форм и писем. Полный текст и версия —
 * в lib/legal/documents.ts, тот же документ отдаётся на /legal/terms.
 */
export default function Page() {
  return <LegalPage slug="terms" />;
}
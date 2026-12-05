import type { Metadata } from 'next';

import { LegalPage } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Политика конфиденциальности',
  alternates: { canonical: '/legal/privacy' },
};

/**
 * Короткий адрес: сюда ведут ссылки из форм и писем. Полный текст и версия —
 * в lib/legal/documents.ts, тот же документ отдаётся на /legal/privacy.
 */
export default function Page() {
  return <LegalPage slug="privacy" />;
}
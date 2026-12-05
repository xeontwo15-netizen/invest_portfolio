import type { Metadata } from 'next';

import './globals.css';
import { APP_NAME } from '@/lib/constants';

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: 'Учёт инвестиционного портфеля и дивидендов: активы, оценки, денежные потоки.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}

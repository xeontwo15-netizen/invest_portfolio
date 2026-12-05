import type { Metadata, Viewport } from 'next';

import './globals.css';
import '@/components/themes/tokens.css';
import { ThemeProvider } from '@/components/themes/ThemeProvider';
import { CookieBanner } from '@/components/screens/CookieBanner';
import { APP_NAME } from '@/lib/constants';

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: 'Учёт инвестиционного портфеля и дивидендов: активы, оценки, денежные потоки.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0F1115' },
    { media: '(prefers-color-scheme: light)', color: '#F7F8FA' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning обязателен: next-themes выставляет data-theme на
    // <html> ещё до гидратации, и без него React ругается на рассинхрон атрибутов.
    <html lang="ru" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {children}
          <CookieBanner />
        </ThemeProvider>
      </body>
    </html>
  );
}

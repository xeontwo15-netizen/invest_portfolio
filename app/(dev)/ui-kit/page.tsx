import type { Metadata } from 'next';

import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { ToastProvider } from '@/components/ui/Toast';

import { UiKitGallery } from './UiKitGallery';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'UI-кит — компоненты на токенах',
  description: 'Витрина дизайн-системы: кнопки, поля, таблицы, оверлеи, состояния и доменные компоненты в трёх темах.',
  robots: { index: false, follow: false },
};

/**
 * /ui-kit — внутренняя витрина. Не индексируется и не входит в навигацию
 * продукта: это инструмент команды, а не страница для пользователя.
 */
export default function UiKitPage() {
  return (
    <ToastProvider>
      <div className={styles.bar}>
        <span className={styles.brand}>Invest Tracker · UI-кит</span>
        <ThemeSwitcher size="sm" showLabels />
      </div>
      <UiKitGallery />
    </ToastProvider>
  );
}

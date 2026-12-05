'use client';

import { useEffect, useId, useRef } from 'react';

import styles from './Dialog.module.css';

/**
 * Dialog — модальное окно на нативном <dialog>.
 *
 * Почему нативный: `showModal()` сам делает фокус-ловушку, `Esc` и возврат
 * фокуса на элемент, который открыл окно. Свой focus-trap — это код, который
 * почти всегда ломается на мобильных и в Safari. Анимация — CSS, без
 * framer-motion: 150–250 мс хватает, а +130 КБ бандла ради двух кейсов не нужны
 * (если появится сложная анимация списков — заменим на библиотеку точечно).
 *
 * Props:
 *   open / onClose — контролируемое состояние;
 *   title, description — заголовок и подпись (обязательны: у диалога должен быть
 *   доступный заголовок, иначе скринридер объявит просто «диалог»);
 *   footer — зона действий (кнопки);
 *   size — 'sm' | 'md' (default) | 'lg'.
 */
export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
};

export function Dialog({ open, onClose, title, description, footer, children, size = 'md' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const autoId = useId();
  const titleId = `dialog-title-${autoId}`;
  const descId = `dialog-desc-${autoId}`;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, styles[size]].join(' ')}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Закрыть окно">
          ✕
        </button>
      </div>

      {description ? (
        <p id={descId} className={styles.description}>
          {description}
        </p>
      ) : null}

      <div className={styles.body}>{children}</div>

      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </dialog>
  );
}

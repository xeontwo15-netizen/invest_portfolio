'use client';

import { useEffect, useId, useRef } from 'react';

import styles from './Sheet.module.css';

/**
 * Sheet — выезжающая панель: мобильное меню, фильтры, карточка на пол-экрана.
 *
 * Реализация на нативном <dialog>, как и Dialog: бесплатно получаем фокус-ловушку,
 * Esc и возврат фокуса. Отличие — позиция у края и анимация сбоку.
 *
 * Props:
 *   side — 'right' (default) | 'left';
 *   size — ширина панели: 'sm' 320px | 'md' 420px | 'lg' 560px | 'full'.
 */
export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'right' | 'left';
  size?: 'sm' | 'md' | 'lg' | 'full';
  children?: React.ReactNode;
  footer?: React.ReactNode;
};

export function Sheet({ open, onClose, title, side = 'right', size = 'md', children, footer }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const autoId = useId();
  const titleId = `sheet-title-${autoId}`;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={[styles.sheet, styles[side], styles[size]].join(' ')}
      aria-labelledby={titleId}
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
        <button type="button" className={styles.close} onClick={onClose} aria-label="Закрыть панель">
          ✕
        </button>
      </div>
      <div className={styles.body}>{children}</div>
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </dialog>
  );
}

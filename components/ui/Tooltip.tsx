'use client';

import { useId, useState } from 'react';

import styles from './Tooltip.module.css';

/**
 * Tooltip — пояснение к элементу по наведению и по фокусу (клавиатура).
 *
 * Правила:
 *  - показывается и на focus-visible: иначе подсказка недоступна с клавиатуры;
 *  - связан через aria-describedby, а не «текст рядом»;
 *  - это подсказка, а не обязательный текст: важное дублируется в интерфейсе;
 *  - `side` двигает пузырь (top по умолчанию, bottom — для верхних панелей).
 *
 * Без портала: пузырь позиционируется абсолютно от обёртки. Для элементов
 * внутри overflow:hidden используйте `inline` вариант или перенесите элемент.
 */
export type TooltipProps = {
  content: React.ReactNode;
  children: React.ReactElement;
  side?: 'top' | 'bottom';
  /** Не показывать (например, на тач-устройствах). */
  disabled?: boolean;
};

export function Tooltip({ content, children, side = 'top', disabled = false }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();

  if (disabled) return children;

  return (
    <span
      className={styles.wrap}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      <span aria-describedby={open ? id : undefined} className={styles.child}>
        {children}
      </span>
      {open ? (
        <span role="tooltip" id={id} className={[styles.bubble, side === 'bottom' ? styles.bottom : ''].join(' ')}>
          {content}
        </span>
      ) : null}
    </span>
  );
}

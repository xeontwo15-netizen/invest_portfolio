'use client';

import { forwardRef, useId } from 'react';

import styles from './Input.module.css';

/**
 * Input — текстовое поле с лейблом, подсказкой и ошибкой.
 *
 * Props:
 *   label     — видимый лейбл (обязателен: placeholder не заменяет лейбл);
 *   error     — текст ошибки; переводит поле в aria-invalid и красит рамку;
 *   hint      — подсказка под полем, живёт вместе с ошибкой в одном описании;
 *   iconLeft  — иконка 16×16 внутри поля (декоративная, aria-hidden);
 *   suffix    — единица измерения справа («шт.», «₽»);
 *   loading   — не используется: у поля нет состояния загрузки, это не прогресс.
 *
 * Почему forwardRef: формы, react-hook-form и фокус-менеджмент диалогов
 * обращаются к DOM-узлу. Компонент, который не отдаёт ref, ломает фокус-ловушку.
 */
export type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label: string;
  error?: string;
  hint?: string;
  iconLeft?: React.ReactNode;
  suffix?: string;
  inputSize?: 'sm' | 'md' | 'lg';
  hideLabel?: boolean;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, iconLeft, suffix, inputSize = 'md', hideLabel = false, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? `input-${autoId}`;
  const describedBy = [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? styles.srOnly : styles.label}>
        {label}
      </label>

      <div
        className={[styles.control, styles[inputSize], error ? styles.invalid : '', rest.disabled ? styles.disabled : '']
          .filter(Boolean)
          .join(' ')}
      >
        {iconLeft ? (
          <span className={styles.icon} aria-hidden>
            {iconLeft}
          </span>
        ) : null}

        <input
          ref={ref}
          id={inputId}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        />

        {suffix ? (
          <span className={styles.suffix} aria-hidden>
            {suffix}
          </span>
        ) : null}
      </div>

      {error ? (
        <p id={`${inputId}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${inputId}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

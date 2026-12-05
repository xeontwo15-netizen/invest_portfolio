'use client';

import { forwardRef, useEffect, useId, useRef, useState } from 'react';

import styles from './Select.module.css';

export type SelectOption = { value: string; label: string; disabled?: boolean };

/**
 * Select — нативный <select>, стилизованный под систему.
 *
 * Почему нативный по умолчанию: мобильные ОС дают свой пикер, а клавиатура и
 * скринридеры работают без единой строки JS. Кастомный список — отдельный
 * компонент SelectList ниже, он нужен только там, где важны иконки и группировка.
 */
export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: SelectOption[];
  error?: string;
  hint?: string;
  selectSize?: 'sm' | 'md' | 'lg';
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, options, error, hint, selectSize = 'md', id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? `select-${autoId}`;
  const describedBy = [error ? `${selectId}-error` : null, hint ? `${selectId}-hint` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={selectId} className={styles.label}>
        {label}
      </label>
      <div className={[styles.control, styles[selectSize], error ? styles.invalid : ''].filter(Boolean).join(' ')}>
        <select
          ref={ref}
          id={selectId}
          className={styles.select}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <span className={styles.caret} aria-hidden>
          ▾
        </span>
      </div>
      {error ? (
        <p id={`${selectId}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${selectId}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

/**
 * SelectList — кастомный список для переключения портфелей и фильтров.
 *
 * Клавиатура: ArrowUp/ArrowDown — движение, Home/End — края, Enter/Space — выбор,
 * Esc — закрыть без выбора, Tab — закрыть и уйти дальше.
 * Внешний клик закрывает список, фокус возвращается на кнопку.
 */
export type SelectListProps = {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
};

export function SelectList({ label, value, options, onChange, className }: SelectListProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function move(step: number) {
    setActive((current) => {
      const next = current + step;
      if (next < 0) return options.length - 1;
      if (next >= options.length) return 0;
      return next;
    });
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div ref={wrapRef} className={[styles.listWrap, className].filter(Boolean).join(' ')}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) setOpen(true);
            else move(event.key === 'ArrowDown' ? 1 : -1);
          }
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        <span className={styles.triggerLabel}>{label}</span>
        <span className={styles.triggerValue}>{selected?.label ?? '—'}</span>
        <span className={styles.caret} aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          aria-activedescendant={`${listId}-${active}`}
          className={styles.list}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              move(1);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              move(-1);
            } else if (event.key === 'Home') {
              event.preventDefault();
              setActive(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              setActive(options.length - 1);
            } else if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              choose(active);
            } else if (event.key === 'Escape') {
              setOpen(false);
              buttonRef.current?.focus();
            } else if (event.key === 'Tab') {
              setOpen(false);
            }
          }}
          tabIndex={-1}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              className={[
                styles.option,
                option.value === value ? styles.selected : '',
                index === active ? styles.active : '',
                option.disabled ? styles.optionDisabled : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {option.label}
              {option.value === value ? <span aria-hidden> ✓</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

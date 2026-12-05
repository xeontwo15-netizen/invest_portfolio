'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import styles from './Toast.module.css';

export type ToastTone = 'success' | 'error' | 'info';

export type ToastInput = {
  tone?: ToastTone;
  title: string;
  description?: string;
  /** Сколько держать на экране, мс. По умолчанию 5000; ошибки — 8000. */
  duration?: number;
};

type ToastRecord = ToastInput & { id: number };

type ToastContextValue = {
  toast: (input: ToastInput) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * ToastProvider — очередь уведомлений.
 *
 * Правила доступности:
 *  - контейнер имеет `aria-live="polite"`, поэтому успех не перебивает чтение;
 *    для ошибок роль `alert` (см. `.error` + role на элементе);
 *  - авто-скрытие останавливается, пока курсор или фокус внутри тоста —
 *    иначе человек не успеет прочитать;
 *  - кнопка «Закрыть» фокусируема: тост не единственный способ убрать его.
 *
 * Анимация — CSS (вход/выход), без внешних библиотек.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastRecord[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current, { ...input, id }].slice(-4));
    return id;
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.viewport} aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <ToastItem key={item.id} toast={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast: оберните приложение в <ToastProvider>');
  return context;
}

function ToastItem({ toast, onDismiss }: { toast: ToastRecord; onDismiss: (id: number) => void }) {
  const tone = toast.tone ?? 'info';
  const duration = toast.duration ?? (tone === 'error' ? 8000 : 5000);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), duration);
    return () => window.clearTimeout(timer);
  }, [paused, duration, toast.id, onDismiss]);

  const icon = tone === 'success' ? '✓' : tone === 'error' ? '!' : 'i';

  return (
    <div
      className={[styles.toast, styles[tone]].join(' ')}
      role={tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className={styles.icon} aria-hidden>
        {icon}
      </span>
      <div className={styles.text}>
        <p className={styles.title}>{toast.title}</p>
        {toast.description ? <p className={styles.description}>{toast.description}</p> : null}
      </div>
      <button type="button" className={styles.close} onClick={() => onDismiss(toast.id)} aria-label="Закрыть уведомление">
        ✕
      </button>
    </div>
  );
}

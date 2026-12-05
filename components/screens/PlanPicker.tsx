'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { formatDate, formatMoney } from '@/lib/format';
import { GRACE_DAYS } from '@/lib/plans';
import styles from './PlanPicker.module.css';

/**
 * Выбор тарифа.
 *
 * Клиент не решает, какой тариф активен: он показывает то, что посчитал сервер,
 * и умеет делать два действия — открыть оплату ЮKassa и отменить/возобновить
 * продление. Pro включается только вебхуком после реального платежа.
 */

export type PlanStateName = 'free' | 'active' | 'grace' | 'canceled' | 'expired';

export type PaymentRow = {
  id: string
  amount: number
  status: 'pending' | 'succeeded' | 'canceled'
  description: string
  paidAt: string | null
  methodTitle: string | null
};

export type PlanPickerProps = {
  plan: 'free' | 'pro'
  state: PlanStateName
  interval: 'month' | 'year' | null
  periodEnd: string | null
  graceUntil: string | null
  prices: { month: number; year: number }
  payments: PaymentRow[]
  paymentsEnabled: boolean
};

const STATE_HINT: Record<PlanStateName, string> = {
  free: 'Бесплатный тариф: хватает, чтобы разобраться и вести один портфель.',
  active: 'Pro активен, автопродление включено.',
  grace: 'Оплата не прошла. Пробуем снова, Pro пока работает — успейте проверить карту.',
  canceled: 'Продление отключено. Pro работает до конца оплаченного периода.',
  expired: 'Pro закончился. Данные и история остались, часть функций вернулась к бесплатным.',
};

const PAYMENT_STATUS: Record<PaymentRow['status'], string> = {
  pending: 'Ждём подтверждения',
  succeeded: 'Оплачено',
  canceled: 'Отменён',
};

export function PlanPicker({
  plan,
  state,
  interval,
  periodEnd,
  graceUntil,
  prices,
  payments,
  paymentsEnabled,
}: PlanPickerProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<'month' | 'year'>(interval ?? 'year');
  const [busy, setBusy] = useState<null | 'checkout' | 'cancel' | 'resume'>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  const isPro = plan === 'pro';
  const canCancel = state === 'active' || state === 'grace';
  const canResume = state === 'canceled' && isPro;

  async function startCheckout() {
    setBusy('checkout');
    setMessage(null);

    try {
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interval: chosen }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setMessage({ tone: 'error', text: readError(payload) });
        return;
      }

      const url: string | null = payload?.data?.confirmationUrl ?? null;
      if (url) {
        // Уводим на страницу оплаты ЮKassa; вернёт назад return_url.
        window.location.assign(url);
        return;
      }

      // Оплата сохранённым способом прошла сразу — тариф уже обновлён вебхуком.
      setMessage({ tone: 'info', text: 'Оплата прошла. Pro активен.' });
      startTransition(() => router.refresh());
    } catch {
      setMessage({ tone: 'error', text: 'Не удалось связаться с сервером. Повторите через минуту.' });
    } finally {
      setBusy(null);
    }
  }

  async function changeSubscription(action: 'cancel' | 'resume') {
    setBusy(action);
    setMessage(null);

    try {
      const response = await fetch('/api/payments/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setMessage({ tone: 'error', text: readError(payload) });
        return;
      }

      setMessage({ tone: 'info', text: payload?.data?.message ?? 'Готово' });
      startTransition(() => router.refresh());
    } catch {
      setMessage({ tone: 'error', text: 'Сервер не ответил. Попробуйте ещё раз.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.status} data-tone={state === 'grace' ? 'warn' : state === 'free' ? 'muted' : 'ok'}>
        <div className={styles.statusMain}>
          <span className={styles.statusPlan}>{plan === 'pro' ? 'Pro' : 'Free'}</span>
          <span className={styles.statusText}>{STATE_HINT[state]}</span>
        </div>
        <div className={styles.statusMeta}>
          {periodEnd ? <span>до {formatDate(periodEnd)}</span> : null}
          {graceUntil && state === 'grace' ? <span>пробный доступ ещё {GRACE_DAYS} дн.</span> : null}
        </div>
      </div>

      <div className={styles.interval} role="radiogroup" aria-label="Период оплаты">
        <button
          type="button"
          role="radio"
          aria-checked={chosen === 'month'}
          className={chosen === 'month' ? styles.intervalActive : styles.intervalItem}
          onClick={() => setChosen('month')}
        >
          Месяц · {prices.month} ₽
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={chosen === 'year'}
          className={chosen === 'year' ? styles.intervalActive : styles.intervalItem}
          onClick={() => setChosen('year')}
        >
          Год · {prices.year} ₽ <span className={styles.save}>−17 %</span>
        </button>
      </div>

      <div className={styles.grid}>
        <article className={plan === 'free' ? styles.cardCurrent : styles.card}>
          <header className={styles.cardHead}>
            <h3 className={styles.cardTitle}>Free</h3>
            {plan === 'free' ? <span className={styles.badge}>текущий</span> : null}
          </header>
          <p className={styles.price}>0 ₽</p>
          <ul className={styles.features}>
            <li>1 портфель и до 20 активов</li>
            <li>Базовый календарь дивидендов</li>
            <li>Импорт отчётов брокеров</li>
            <li>Детский режим: демо-портфель и вводный курс</li>
          </ul>
        </article>

        <article className={plan === 'pro' ? styles.cardCurrent : styles.card}>
          <header className={styles.cardHead}>
            <h3 className={styles.cardTitle}>Pro</h3>
            {plan === 'pro' ? <span className={styles.badge}>текущий</span> : null}
          </header>
          <p className={styles.price}>
            {prices[chosen]} ₽ <span className={styles.per}>/ {chosen === 'year' ? 'год' : 'мес'}</span>
          </p>
          <ul className={styles.features}>
            <li>До 5 портфелей и безлимит активов</li>
            <li>Все API-брокеры</li>
            <li>Прогноз дивидендов и сравнение с IMOEX / S&P 500</li>
            <li>Все курсы и безлимит демо-сделок для ребёнка</li>
          </ul>

          <div className={styles.actions}>
            {isPro && state !== 'expired' ? (
              canCancel ? (
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => changeSubscription('cancel')}
                  disabled={busy !== null || pending}
                >
                  {busy === 'cancel' ? 'Отключаем…' : 'Отключить продление'}
                </button>
              ) : canResume ? (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => changeSubscription('resume')}
                  disabled={busy !== null || pending}
                >
                  {busy === 'resume' ? 'Включаем…' : 'Возобновить продление'}
                </button>
              ) : null
            ) : (
              <button
                type="button"
                className={styles.primary}
                onClick={startCheckout}
                disabled={!paymentsEnabled || busy !== null || pending}
                title={paymentsEnabled ? undefined : 'Платежи ещё не подключены на этом окружении'}
              >
                {busy === 'checkout'
                  ? 'Открываем оплату…'
                  : paymentsEnabled
                    ? `Оформить Pro за ${prices[chosen]} ₽`
                    : 'Оплата скоро появится'}
              </button>
            )}

            {isPro && state !== 'expired' ? (
              <p className={styles.note}>
                Продление {state === 'canceled' ? 'отключено' : 'включено'} · карту можно поменять при следующей оплате
              </p>
            ) : null}
          </div>
        </article>
      </div>

      {message ? (
        <p className={message.tone === 'error' ? styles.error : styles.info} role="status">
          {message.text}
        </p>
      ) : null}

      {payments.length > 0 ? (
        <details className={styles.history}>
          <summary>История платежей ({payments.length})</summary>
          <ul className={styles.historyList}>
            {payments.map((payment) => (
              <li key={payment.id} className={styles.historyRow}>
                <span>{formatDate(payment.paidAt ?? new Date().toISOString())}</span>
                <span className={styles.historyAmount}>{formatMoney(payment.amount, 'RUB')}</span>
                <span data-status={payment.status}>{PAYMENT_STATUS[payment.status]}</span>
                <span className={styles.historyMethod}>{payment.methodTitle ?? 'Карта не сохранена'}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {!paymentsEnabled ? (
        <p className={styles.note}>
          Ключи ЮKassa не заданы — на этом окружении оплата выключена, тариф остаётся бесплатным.
        </p>
      ) : null}
    </div>
  );
}

/** Достаёт человеческое сообщение из конверта `{ error: { message } }`. */
function readError(payload: unknown): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const error = (payload as { error?: { message?: string; code?: string } }).error;
    if (error?.message) return error.message;
    if (error?.code === 'LIMIT_EXCEEDED') return 'Достигнут лимит бесплатного тарифа';
  }
  return 'Не получилось. Попробуйте ещё раз.';
}

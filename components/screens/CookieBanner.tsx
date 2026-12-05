'use client';

import { useEffect, useState } from 'react';

import styles from './CookieBanner.module.css';

/**
 * Баннер cookie.
 *
 * Требование: аналитика включается только после явного согласия, а отказ должен
 * работать не хуже согласия. Решение храним в localStorage: у нас нет
 * серверной сессии у гостя, а cookie-баннер нужен и до входа.
 *
 * Согласие дополнительно отправляем в журнал (/api/consents) — для 152-ФЗ
 * одного localStorage мало: нужна запись «кто, когда, на какую редакцию».
 * Ошибку сети глотаем: сам выбор пользователя сохранён локально, а повторная
 * запись случится при следующем визите.
 */

const STORAGE_KEY = 'invest.cookie-choice.v1';

type Choice = 'all' | 'necessary';

export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      // Приватный режим с запретом storage: показываем баннер, выбор не сохранится.
      setVisible(true);
    }
  }, []);

  function decide(choice: Choice) {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // см. выше — молча продолжаем
    }
    setVisible(false);

    if (choice === 'all') {
      void fetch('/api/consents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'cookie', source: 'banner' }),
      }).catch(() => undefined);
    }
  }

  if (!visible) return null;

  return (
    <>
      {/* Баннер фиксированный: спейсер не даёт ему закрыть последний абзац страницы. */}
      <div className={styles.spacer} aria-hidden="true" />
      <div className={styles.wrap} role="dialog" aria-modal="false" aria-labelledby="cookie-title">
      <div className={styles.text}>
        <strong id="cookie-title">Cookie и аналитика</strong>
        <p>
          Нужны технически необходимые cookie для входа. Аналитику включаем только с вашего
          согласия и без содержимого портфеля.{' '}
          <a href="/legal/cookies" className={styles.link}>
            Подробнее
          </a>
          .
        </p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.ghost} onClick={() => decide('necessary')}>
          Только необходимые
        </button>
        <button type="button" className={styles.primary} onClick={() => decide('all')}>
          Принять аналитику
        </button>
      </div>
      </div>
    </>
  );
}

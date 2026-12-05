import { Mascot } from './Mascot';
import styles from './States.module.css';

/**
 * ErrorState — ошибка, которую человек может исправить или пережить.
 *
 * Props:
 *   title       — что случилось, без кода («Не удалось загрузить портфель»);
 *   description — что это значит и чем грозит («данные не потеряны»);
 *   code        — технический код для поддержки (401, P2025, EAI_AGAIN);
 *   details     — текст для <details> (стек/ответ API) — раскрывается вручную;
 *   retry       — узел действия «Повторить» (обычно Button);
 *   compact     — внутри карточки/таблицы.
 *
 * Правило: сначала объясняем, что с данными (сохранены/нет), потом предлагаем
 * действие. Технические детали — всегда за <details>: они нужны 1 человеку из 100,
 * а пугают всех.
 */
export type ErrorStateProps = {
  title?: string;
  description?: React.ReactNode;
  code?: string;
  details?: string;
  retry?: React.ReactNode;
  compact?: boolean;
  className?: string;
};

export function ErrorState({
  title = 'Что-то пошло не так',
  description = 'Мы уже видим проблему. Данные не потеряны — попробуйте ещё раз.',
  code,
  details,
  retry,
  compact = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={[styles.state, styles.danger, compact ? styles.compact : '', className].filter(Boolean).join(' ')}
    >
      <Mascot pose="error" size={compact ? 84 : 120} decorative className={styles.art} />
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.description}>{description}</p>
      {code ? <span className={styles.code}>{code}</span> : null}
      {retry ? <div className={styles.actions}>{retry}</div> : null}
      {details ? (
        <details className={styles.details}>
          <summary>Технические детали</summary>
          <pre>{details}</pre>
        </details>
      ) : null}
    </div>
  );
}

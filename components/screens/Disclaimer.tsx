import styles from './Disclaimer.module.css';

/**
 * Маркировка аналитических экранов.
 *
 * Зачем: сервис показывает доходность, графики и «следующую выплату». Это
 * расчёт по введённым/полученным данным, а не оценка бумаги. Пометка должна
 * стоять рядом с цифрами (а не только в подвале), иначе пользователь читает
 * метрику как совет.
 *
 * Текст намеренно короткий и одинаковый на всех экранах: разные формулировки
 * на разных страницах легко превращаются в противоречие.
 */
export const INVESTMENT_DISCLAIMER =
  'Не является инвестиционной рекомендацией. Показатели рассчитаны по вашим данным и оценкам ' +
  'и не учитывают ваши цели, опыт и допустимый риск. Решения принимайте самостоятельно.';

export const DATA_DISCLAIMER =
  'Данные берутся из последних оценок и отчётов. Цены могут отставать от рыночных.';

export function Disclaimer({
  variant = 'inline',
  text = INVESTMENT_DISCLAIMER,
  className,
}: {
  variant?: 'inline' | 'card';
  text?: string;
  className?: string;
}) {
  return (
    <p
      className={[styles.base, styles[variant], className].filter(Boolean).join(' ')}
      // role=note, а не alert: информация не срочная, но её должны услышать
      // скринридеры при навигации по разделу.
      role="note"
    >
      <span aria-hidden className={styles.mark}>
        i
      </span>
      <span>{text}</span>
    </p>
  );
}

import { Mascot, type MascotPose } from './Mascot';
import styles from './States.module.css';

/**
 * EmptyState — «здесь пока ничего нет, но это нормально».
 *
 * Props:
 *   title       — короткий заголовок-действие («Портфель пуст»);
 *   description — одна-две фразы: почему пусто и что появится;
 *   mascot      — поза Мии: 'hello' (default) | 'explain' | 'waiting' | 'success' | 'none';
 *   action      — основная кнопка (Button);
 *   secondaryAction — вторая ссылка, если путь не один;
 *   compact     — для пустого состояния внутри карточки/таблицы.
 *
 * Правило: пустое состояние всегда объясняет, что произойдёт после действия.
 * «Нет данных» без следующего шага — не пустое состояние, а ошибка дизайна.
 */
export type EmptyStateProps = {
  title: string;
  description?: React.ReactNode;
  mascot?: MascotPose | 'none';
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  compact?: boolean;
  className?: string;
};

export function EmptyState({
  title,
  description,
  mascot = 'hello',
  action,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div className={[styles.state, compact ? styles.compact : '', className].filter(Boolean).join(' ')}>
      {mascot !== 'none' ? <Mascot pose={mascot} size={compact ? 84 : 120} decorative className={styles.art} /> : null}
      <h3 className={styles.title}>{title}</h3>
      {description ? <p className={styles.description}>{description}</p> : null}
      {action || secondaryAction ? (
        <div className={styles.actions}>
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

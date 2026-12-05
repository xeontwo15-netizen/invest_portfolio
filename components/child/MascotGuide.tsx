import styles from './MascotGuide.module.css';

export type MascotPose = 'hello' | 'explain' | 'success' | 'error' | 'waiting';

const ALT: Record<MascotPose, string> = {
  hello: 'Мия машет рукой и держит монету',
  explain: 'Мия показывает карточку с графиком',
  success: 'Мия подняла руки — получилось',
  error: 'Мия задумалась: что-то пошло не так',
  waiting: 'Мия ждёт — данные загружаются',
};

/**
 * MascotGuide — маскот и его реплика в пузыре.
 *
 * Смысл: реплика — это текст интерфейса, а не картинка. Поэтому она живёт
 * в разметке (переводится, читается скринридером), а картинка декоративна
 * при наличии текста. Размер — только из шкалы, чтобы маскот не «плавал»
 * между экранами.
 *
 * `src` по умолчанию /mascot/placeholder.png: позы Мии подключены в другом
 * компоненте (components/ui/Mascot.tsx), здесь — нейтральная заглушка для
 * сценариев, где поза ещё не нарисована.
 */
export type MascotGuideProps = {
  message: string;
  pose?: MascotPose;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Реплика справа (default) или снизу. */
  layout?: 'inline' | 'stacked';
  action?: React.ReactNode;
  className?: string;
};

export function MascotGuide({
  message,
  pose = 'hello',
  src = '/mascot/placeholder.png',
  size = 'md',
  layout = 'inline',
  action,
  className,
}: MascotGuideProps) {
  return (
    <div
      className={[styles.guide, styles[size], layout === 'stacked' ? styles.stacked : '', className]
        .filter(Boolean)
        .join(' ')}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.image} src={src} alt={ALT[pose]} width={size === 'sm' ? 56 : size === 'md' ? 80 : 112} height={size === 'sm' ? 62 : size === 'md' ? 88 : 123} />
      <div className={styles.bubble}>
        <p className={styles.message}>{message}</p>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
    </div>
  );
}

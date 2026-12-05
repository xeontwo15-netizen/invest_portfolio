import styles from './Card.module.css';

/**
 * Card — базовая поверхность интерфейса.
 *
 * Props:
 *   variant     — 'surface' (default) | 'elevated' | 'flat';
 *   padding     — 'none' | 'sm' | 'md' (default) | 'lg' — внутренний отступ,
 *                 общий для Header/Body/Footer (через --card-pad);
 *   interactive — карточка-ссылка: hover-подъём, фокус-кольцо, cursor;
 *   as          — тег: 'div' (default) | 'article' | 'section' | 'li';
 *   className   — внешние классы (выравнивание в сетке).
 *
 * Композиция:
 *   <Card>
 *     <CardHeader title="Портфель" subtitle="3 актива" action={<Button …/>} />
 *     <CardBody>…</CardBody>
 *     <CardFooter>…</CardFooter>
 *   </Card>
 */
export type CardProps = {
  variant?: 'surface' | 'elevated' | 'flat';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  as?: 'div' | 'article' | 'section' | 'li';
  className?: string;
  children?: React.ReactNode;
};

export function Card({
  variant = 'surface',
  padding = 'md',
  interactive = false,
  as: Tag = 'div',
  className,
  children,
}: CardProps) {
  return (
    <Tag
      className={[styles.card, styles[variant], styles[`pad-${padding}`], interactive ? styles.interactive : '', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </Tag>
  );
}

export type CardHeaderProps = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Действие справа: кнопка «Добавить», бейдж статуса, меню «…». */
  action?: React.ReactNode;
  /** Уровень заголовка: карточка не всегда семантический заголовок. */
  as?: 'div' | 'h2' | 'h3';
  className?: string;
};

export function CardHeader({ title, subtitle, action, as: Tag = 'div', className }: CardHeaderProps) {
  return (
    <div className={[styles.header, className].filter(Boolean).join(' ')}>
      <div className={styles.headerText}>
        <Tag className={styles.title}>{title}</Tag>
        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={[styles.body, className].filter(Boolean).join(' ')}>{children}</div>;
}

export function CardFooter({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={[styles.footer, className].filter(Boolean).join(' ')}>{children}</div>;
}

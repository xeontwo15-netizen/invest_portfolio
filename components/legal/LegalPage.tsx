import { LEGAL_OPERATOR, getLegalDocument } from '@/lib/legal/documents';

import styles from '@/app/(legal)/legal/legal.module.css';
import layout from './LegalPage.module.css';

/**
 * Статический документ по короткому адресу (/privacy, /terms, /offer).
 *
 * Зачем отдельный компонент: те же документы уже живут на /legal/[slug], и
 * копировать разметку блоков в три страницы — гарантированное расхождение при
 * первой же правке текста. Здесь один рендерер для обоих адресов.
 *
 * `layout.wrap` нужен потому, что короткие адреса лежат вне группы `(legal)` и
 * не получают её отступы; без него текст прилипает к краю экрана.
 */
export function LegalPage({ slug }: { slug: string }) {
  const document = getLegalDocument(slug);
  if (!document) {
    return (
      <div className={layout.wrap}>
        <p>Документ не найден.</p>
      </div>
    );
  }

  return (
    <div className={layout.wrap}>
      <article className={styles.page}>
        <div className={styles.meta}>
          <span className={styles.chip}>Редакция {document.version}</span>
          <span className={styles.chip}>действует с {document.effectiveDate}</span>
          <span className={styles.chip}>{document.audience}</span>
        </div>

        <h1 className={styles.title}>{document.title}</h1>
        <p className={styles.lead}>{document.summary}</p>

        <div className={styles.doc}>
          {document.blocks.map((block, index) => {
            const key = `${block.kind}-${index}`;
            if (block.kind === 'h') return <h2 key={key}>{block.text}</h2>;
            if (block.kind === 'ul') {
              return (
                <ul key={key}>
                  {block.items.map((item, itemIndex) => (
                    <li key={`${key}-${itemIndex}`}>{item}</li>
                  ))}
                </ul>
              );
            }
            if (block.kind === 'note') {
              return (
                <p key={key} className={styles.note}>
                  {block.text}
                </p>
              );
            }
            return <p key={key}>{block.text}</p>;
          })}
        </div>

        <p className={styles.lead} style={{ marginTop: 'var(--space-6)' }}>
          Вопросы по документу: {LEGAL_OPERATOR.email}. Версия {document.version} от {document.effectiveDate}{' '}
          зафиксирована в журнале согласий при принятии.
        </p>
      </article>
    </div>
  );
}

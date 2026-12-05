import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { getLegalDocument, LEGAL_DOCUMENTS, LEGAL_OPERATOR } from '@/lib/legal/documents';

import styles from '../legal.module.css';

type Params = { slug: string };

/** Документы статичны: их не нужно пересобирать на каждый запрос. */
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return LEGAL_DOCUMENTS.map((document) => ({ slug: document.slug }));
}

export function generateMetadata({ params }: { params: Params }): Metadata {
  const document = getLegalDocument(params.slug);
  if (!document) return { title: 'Документ не найден' };
  return {
    title: document.title,
    description: document.summary,
    alternates: { canonical: `/legal/${document.slug}` },
  };
}

export default function LegalDocumentPage({ params }: { params: Params }) {
  const document = getLegalDocument(params.slug);
  if (!document) notFound();

  return (
    <article>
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
        Вопросы по документу: {LEGAL_OPERATOR.email}. Версия {document.version} от{' '}
        {document.effectiveDate} зафиксирована в журнале согласий при принятии.
      </p>
    </article>
  );
}

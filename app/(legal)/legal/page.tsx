import Link from 'next/link';
import type { Metadata } from 'next';

import { LEGAL_DOCUMENTS, LEGAL_OPERATOR } from '@/lib/legal/documents';

import styles from './legal.module.css';

export const metadata: Metadata = {
  title: 'Юридические документы',
  description:
    'Политика конфиденциальности, пользовательское соглашение, согласия и оферта подписки. Сервис учёта инвестиций, не брокер.',
};

export default function LegalIndexPage() {
  return (
    <>
      <h1 className={styles.indexTitle}>Юридические документы</h1>
      <p className={styles.lead}>
        {LEGAL_OPERATOR.productName} — сервис учёта инвестиционного портфеля. Мы не брокер, не
        храним деньги и не даём инвестиционных рекомендаций. Ниже — документы, которые
        определяют, как мы работаем с вашими данными и оплатой.
      </p>

      <ul className={styles.list}>
        {LEGAL_DOCUMENTS.map((document) => (
          <li key={document.slug}>
            <Link className={styles.card} href={`/legal/${document.slug}`}>
              <span className={styles.cardTitle}>
                {document.navTitle}
                <span className={styles.chip}>ред. {document.version}</span>
              </span>
              <p className={styles.cardSummary}>{document.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

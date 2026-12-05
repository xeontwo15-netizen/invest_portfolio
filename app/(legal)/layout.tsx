import Link from 'next/link';
import type { ReactNode } from 'react';

import { LEGAL_DOCUMENTS, LEGAL_OPERATOR } from '@/lib/legal/documents';

import styles from './legal/legal.module.css';

/**
 * Общий каркас юридических страниц.
 *
 * Отдельный layout, а не (dashboard): документы должны открываться без входа,
 * иначе пользователь не сможет прочитать их до регистрации — это требование
 * и 152-ФЗ, и здравого смысла.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/">
          <span aria-hidden className={styles.brandMark}>
            ₽
          </span>
          {LEGAL_OPERATOR.productName}
        </Link>
        <nav className={styles.headerLinks} aria-label="Юридические документы">
          <Link className={styles.headerLink} href="/legal">
            Все документы
          </Link>
          <Link className={styles.headerLink} href="/legal/terms">
            Соглашение
          </Link>
          <Link className={styles.headerLink} href="/legal/privacy">
            Конфиденциальность
          </Link>
          <Link className={styles.headerLink} href="/legal/offer">
            Оферта
          </Link>
        </nav>
      </header>

      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <div className={styles.footerLinks}>
          {LEGAL_DOCUMENTS.map((document) => (
            <Link key={document.slug} className={styles.headerLink} href={`/legal/${document.slug}`}>
              {document.navTitle}
            </Link>
          ))}
        </div>
        <div>
          {LEGAL_OPERATOR.name} · ИНН {LEGAL_OPERATOR.inn} · {LEGAL_OPERATOR.email}
        </div>
        <div>
          Сервис не является брокером, не хранит денежные средства и не даёт инвестиционных
          рекомендаций.
        </div>
      </footer>
    </div>
  );
}

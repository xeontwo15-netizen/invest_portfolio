import Link from 'next/link';

import { BrokerConnections, type ConnectionView } from '@/components/screens/BrokerConnections';
import { BROKERS } from '@/lib/brokers/catalog';
import { prisma } from '@/lib/prisma';
import { requirePageUser } from '@/lib/rbac';
import styles from './page.module.css';

/**
 * Подключение брокеров.
 *
 * Сервер читает только безопасные поля подключения (id, брокер, статус, даты):
 * зашифрованные токены не покидают сервер даже в виде ciphertext — клиенту они
 * не нужны. Список брокеров приходит из lib/brokers/catalog.ts, который
 * специально не тянет адаптеры.
 */

export const dynamic = 'force-dynamic';

export default async function BrokersPage() {
  const user = await requirePageUser();

  const rows = await prisma.brokerConnection.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      broker: true,
      externalAccountId: true,
      status: true,
      connectedAt: true,
      lastSyncedAt: true,
    },
    orderBy: { connectedAt: 'desc' },
  });

  const connections: ConnectionView[] = rows.map((row) => ({
    id: row.id,
    broker: row.broker,
    externalAccountId: row.externalAccountId,
    status: row.status,
    connectedAt: row.connectedAt.toISOString(),
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  }));

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Брокеры</h1>
          <p className={styles.subtitle}>
            Живой API — для Т-Инвестиций, ALOR, Финама и БКС. Сбер, ВТБ и Альфа отдают только отчёты: их импорт работает
            через файл из личного кабинета.
          </p>
        </div>
        <Link href="/dashboard" className={styles.backLink}>
          ← К портфелю
        </Link>
      </header>

      <BrokerConnections connections={connections} available={[...BROKERS]} />

      <section className={styles.notes} aria-label="Как это работает">
        <h2 className={styles.notesTitle}>Что происходит с токеном</h2>
        <ul className={styles.notesList}>
          <li>Токен шифруется AES-256-GCM ключом BROKER_ENCRYPTION_KEY и хранится в зашифрованном виде.</li>
          <li>В браузер он не возвращается даже частично: после сохранения поле пустое.</li>
          <li>Все запросы к брокеру идут с сервера — CORS и утечки токена в клиентском JS нет.</li>
          <li>Данные брокера кешируются: если API недоступен, вы увидите последние с меткой «данные на …».</li>
          <li>Отозвать доступ можно пере-вводом другого токена или в личном кабинете брокера.</li>
        </ul>
      </section>
    </div>
  );
}

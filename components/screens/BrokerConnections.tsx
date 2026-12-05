'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { formatDate, formatRelativeDay, plural } from '@/lib/format';
import { BROKER_STATUS_LABEL, labelOf } from '@/lib/labels';
import type { BrokerMeta } from '@/lib/brokers/catalog';
import styles from './BrokerConnections.module.css';

/**
 * Подключения брокеров.
 *
 * Клиентский компонент: формы ввода токена, проверка соединения и синхронизация
 * — это запросы по нажатию. Токен уходит на сервер в теле POST, ответ его не
 * содержит никогда (сервер шифрует и не отдаёт обратно) — поэтому после
 * сохранения в поле остаётся пусто, а не звёздочки «••••».
 *
 * Для брокеров без API (Сбер, ВТБ, Альфа) вместо формы — переход на импорт
 * отчёта: притворяться, что у них есть API, значит обещать несуществующее.
 */

export type ConnectionView = {
  id: string;
  broker: string;
  externalAccountId: string | null;
  status: string;
  connectedAt: string;
  lastSyncedAt: string | null;
};

type Feedback = { kind: 'ok' | 'error'; text: string } | null;

export function BrokerConnections({ connections, available }: { connections: ConnectionView[]; available: BrokerMeta[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [openForm, setOpenForm] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const apiBrokers = available.filter((broker) => broker.integration === 'api');
  const parserBrokers = available.filter((broker) => broker.integration === 'parser');

  const connectionFor = (kind: string) => connections.find((item) => item.broker === kind);

  async function handleSubmit(broker: string, formData: FormData) {
    setBusy(broker);
    const body: Record<string, unknown> = { broker };
    for (const [key, value] of formData.entries()) {
      // consent — это чек-бокс: браузер присылает "on", а API ждёт boolean.
      if (key === 'consent') continue;
      if (typeof value === 'string' && value.trim() !== '') body[key] = value.trim();
    }

    if (formData.get('consent') !== 'on') {
      setFeedback((current) => ({
        ...current,
        [broker]: { kind: 'error', text: 'Подтвердите согласие на передачу ключа — без него подключение не создаётся' },
      }));
      setBusy(null);
      return;
    }
    body.consent = true;

    try {
      const response = await fetch('/api/brokers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setFeedback((current) => ({ ...current, [broker]: { kind: 'error', text: payload.error?.message ?? 'Не удалось сохранить подключение' } }));
        return;
      }
      setFeedback((current) => ({ ...current, [broker]: { kind: 'ok', text: 'Подключение сохранено. Можно проверить связь.' } }));
      setOpenForm(null);
      startTransition(() => router.refresh());
    } catch {
      setFeedback((current) => ({ ...current, [broker]: { kind: 'error', text: 'Сеть недоступна — токен не сохранён' } }));
    } finally {
      setBusy(null);
    }
  }

  async function handleTest(broker: string, connectionId: string) {
    setBusy(broker);
    try {
      const response = await fetch(`/api/brokers/${broker}/test-connection?connectionId=${connectionId}`, { method: 'POST' });
      const payload = (await response.json()) as { data?: { ok: boolean; message?: string }; error?: { message: string } };
      const ok = payload.data?.ok ?? false;
      setFeedback((current) => ({
        ...current,
        [broker]: {
          kind: ok ? 'ok' : 'error',
          text: ok ? 'Связь есть: API ответил на запрос' : (payload.data?.message ?? payload.error?.message ?? 'API не ответил'),
        },
      }));
    } catch {
      setFeedback((current) => ({ ...current, [broker]: { kind: 'error', text: 'Запрос не прошёл — проверьте сеть' } }));
    } finally {
      setBusy(null);
    }
  }

  async function handleSync(broker: string, connectionId: string) {
    setBusy(broker);
    try {
      const portfolio = await fetch(`/api/brokers/${broker}/portfolio?connectionId=${connectionId}`).then((r) => r.json());
      if (portfolio.error) {
        setFeedback((current) => ({ ...current, [broker]: { kind: 'error', text: portfolio.error.message } }));
        return;
      }
      const count = Array.isArray(portfolio.data?.data) ? portfolio.data.data.length : 0;
      const cached = Boolean(portfolio.data?.cached);
      setFeedback((current) => ({
        ...current,
        [broker]: {
          kind: 'ok',
          text: `Получено ${count} ${plural(count, ['позиция', 'позиции', 'позиций'])}${cached ? ' · данные из кеша' : ''}`,
        },
      }));
    } catch {
      setFeedback((current) => ({ ...current, [broker]: { kind: 'error', text: 'Синхронизация не прошла — попробуйте позже' } }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.wrap}>
      <Card padding="none">
        <CardHeader
          title="С живым API"
          subtitle="Токен хранится в зашифрованном виде и никогда не возвращается в браузер"
        />
        <CardBody className={styles.list}>
          {apiBrokers.map((broker) => {
            const connection = connectionFor(broker.kind);
            const note = feedback[broker.kind];
            const isBusy = busy === broker.kind;
            const formOpen = openForm === broker.kind;
            return (
              <div key={broker.kind} className={styles.row}>
                <div className={styles.rowHead}>
                  <div className={styles.rowTitle}>
                    <strong>{broker.label}</strong>
                    <span className={styles.rowNotes}>{broker.notes}</span>
                  </div>
                  <div className={styles.rowStatus}>
                    {connection ? (
                      <Badge tone={connection.status === 'active' ? 'success' : connection.status === 'expired' ? 'warning' : 'danger'} size="sm" dot>
                        {labelOf(BROKER_STATUS_LABEL, connection.status)}
                      </Badge>
                    ) : (
                      <Badge tone="neutral" size="sm">
                        не подключён
                      </Badge>
                    )}
                  </div>
                </div>

                {connection ? (
                  <p className={styles.connectionMeta}>
                    Счёт {connection.externalAccountId ?? '—'} · подключён {formatDate(connection.connectedAt)}
                    {connection.lastSyncedAt ? ` · синхронизация ${formatRelativeDay(connection.lastSyncedAt)}` : ' · синхронизаций не было'}
                  </p>
                ) : (
                  <p className={styles.connectionMeta}>Требуется {broker.tokenHint ?? 'токен API'} из личного кабинета брокера.</p>
                )}

                <div className={styles.actions}>
                  <Button variant={connection ? 'secondary' : 'primary'} size="sm" onClick={() => setOpenForm(formOpen ? null : broker.kind)}>
                    {connection ? 'Обновить токен' : 'Ввести токен'}
                  </Button>
                  {connection ? (
                    <>
                      <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => void handleTest(broker.kind, connection.id)}>
                        {isBusy ? 'Проверяем…' : 'Проверить связь'}
                      </Button>
                      <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => void handleSync(broker.kind, connection.id)}>
                        Синхронизировать
                      </Button>
                    </>
                  ) : null}
                </div>

                {formOpen ? (
                  <form
                    className={styles.form}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleSubmit(broker.kind, new FormData(event.currentTarget));
                    }}
                  >
                    <label className={styles.field}>
                      <span>{broker.tokenHint ?? 'Токен'}</span>
                      <input name="token" type="password" autoComplete="off" required minLength={4} className={styles.input} />
                    </label>
                    <label className={styles.field}>
                      <span>Номер счёта (необязательно)</span>
                      <input name="accountId" type="text" autoComplete="off" className={styles.input} />
                    </label>
                    <label className={styles.consent}>
                      <input name="consent" type="checkbox" required />
                      <span>
                        Согласен передать ключ API и данные счёта сервису Invest Tracker. Ключ хранится зашифрованным,
                        используется только для запросов к брокеру и не передаётся третьим лицам. Факт согласия
                        сохраняется в журнале с датой и IP.
                      </span>
                    </label>
                    <div className={styles.formActions}>
                      <Button type="submit" variant="primary" size="sm" loading={isBusy} loadingText="Сохраняем…">
                        Сохранить
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setOpenForm(null)}>
                        Отмена
                      </Button>
                    </div>
                    <p className={styles.privacy}>Токен шифруется ключом BROKER_ENCRYPTION_KEY. Отозвать доступ можно здесь же (пере-ввод) или в личном кабинете брокера.</p>
                  </form>
                ) : null}

                {note ? (
                  <p className={note.kind === 'ok' ? styles.feedbackOk : styles.feedbackError} role="status">
                    {note.text}
                  </p>
                ) : null}
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card padding="none">
        <CardHeader title="Через отчёт" subtitle="Публичного веб-API нет — работаем с выгрузкой из личного кабинета" />
        <CardBody className={styles.list}>
          {parserBrokers.map((broker) => (
            <div key={broker.kind} className={styles.row}>
              <div className={styles.rowHead}>
                <div className={styles.rowTitle}>
                  <strong>{broker.label}</strong>
                  <span className={styles.rowNotes}>{broker.notes}</span>
                </div>
                <Badge tone="neutral" size="sm">
                  отчёт
                </Badge>
              </div>
              <div className={styles.actions}>
                <Link href="/dashboard/import">
                  <Button variant="secondary" size="sm">
                    Загрузить отчёт
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      {pending ? <p className={styles.pending}>Обновляем список подключений…</p> : null}
    </div>
  );
}

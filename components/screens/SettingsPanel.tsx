'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { PlanPicker, type PlanPickerProps } from '@/components/screens/PlanPicker';
import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import { formatDate } from '@/lib/format';
import styles from './SettingsPanel.module.css';

/**
 * Настройки: тема, детские аккаунты, тариф.
 *
 * Клиентский компонент, потому что здесь живут формы и мгновенное переключение
 * темы (next-themes меняет data-theme без перезагрузки — ровно то, что просит
 * приёмка). Данные списка детей приходят с сервера, после создания список
 * обновляется через router.refresh().
 */

export type ChildAccount = {
  id: string;
  name: string | null;
  email: string;
  createdAt: string;
  progress?: {
    lessons: number;
    points: number;
    badges: number;
    lastActivityAt: string | null;
  };
};

type Feedback = { kind: 'ok' | 'error'; text: string } | null;

export function SettingsPanel({
  children,
  canManageChildren,
  plan,
}: {
  children: ChildAccount[];
  canManageChildren: boolean;
  plan: PlanPickerProps;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function handleCreate(formData: FormData) {
    setBusy(true);
    setFeedback(null);
    const payload = {
      name: String(formData.get('name') ?? ''),
      email: String(formData.get('email') ?? ''),
      password: String(formData.get('password') ?? ''),
      childAge: Number(formData.get('childAge') ?? 0),
      parentalConsent: formData.get('parentalConsent') === 'on',
    };
    try {
      const response = await fetch('/api/child-accounts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setFeedback({ kind: 'error', text: result.error?.message ?? 'Не удалось создать аккаунт' });
        return;
      }
      setFeedback({ kind: 'ok', text: 'Аккаунт создан. Отдайте ребёнку email и пароль — вход через обычную страницу входа.' });
      setFormOpen(false);
      startTransition(() => router.refresh());
    } catch {
      setFeedback({ kind: 'error', text: 'Сеть недоступна — аккаунт не создан' });
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink(id: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/child-accounts?id=${id}`, { method: 'DELETE' });
      const result = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setFeedback({ kind: 'error', text: result.error?.message ?? 'Не удалось отвязать аккаунт' });
        return;
      }
      setFeedback({ kind: 'ok', text: 'Доступ к детскому режиму закрыт, история ребёнка сохранена.' });
      startTransition(() => router.refresh());
    } catch {
      setFeedback({ kind: 'error', text: 'Сеть недоступна — изменения не применены' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <Card>
        <CardHeader title="Оформление" subtitle="Тема применяется мгновенно, без перезагрузки страницы" />
        <CardBody>
          <ThemeSwitcher size="md" showLabels />
          <p className={styles.hint}>
            Детский режим всегда игровой: тема game включается на детских страницах автоматически и не зависит от
            взрослого выбора.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Детский аккаунт"
          subtitle={canManageChildren ? 'Ребёнок видит только игрушечный портфель и квизы' : 'Управлять может только родитель'}
          action={
            canManageChildren ? (
              <Button variant="secondary" size="sm" onClick={() => setFormOpen((value) => !value)}>
                {formOpen ? 'Свернуть' : 'Добавить ребёнка'}
              </Button>
            ) : (
              <Badge tone="neutral" size="sm">
                нет доступа
              </Badge>
            )
          }
        />
        <CardBody>
          {children.length === 0 ? (
            <p className={styles.empty}>
              Детский аккаунт ещё не создан. Ребёнок не увидит реальные суммы и счета — только демо-портфель, копилку и
              квиз.
            </p>
          ) : (
            <ul className={styles.childList}>
              {children.map((child) => (
                <li key={child.id} className={styles.childRow}>
                  <div>
                    <strong>{child.name ?? 'Без имени'}</strong>
                    <span className={styles.childEmail}>{child.email}</span>
                    <span className={styles.childMeta}>добавлен {formatDate(child.createdAt)}</span>
                    <span className={styles.childProgress}>
                      {child.progress && child.progress.lessons > 0
                        ? `уровней пройдено: ${child.progress.lessons} · баллов: ${child.progress.points} · бейджей: ${child.progress.badges} · последнее занятие ${formatDate(child.progress.lastActivityAt ?? child.createdAt)}`
                        : 'ещё не проходил курсы'}
                    </span>
                  </div>
                  {canManageChildren ? (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleUnlink(child.id)}>
                      Отключить доступ
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {formOpen && canManageChildren ? (
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreate(new FormData(event.currentTarget));
              }}
            >
              <label className={styles.field}>
                <span>Имя ребёнка</span>
                <input name="name" type="text" required maxLength={60} className={styles.input} />
              </label>
              <label className={styles.field}>
                <span>Email для входа</span>
                <input name="email" type="email" required autoComplete="off" className={styles.input} />
              </label>
              <label className={styles.field}>
                <span>Пароль (от 8 символов)</span>
                <input name="password" type="password" required minLength={8} autoComplete="new-password" className={styles.input} />
              </label>
              <label className={styles.field}>
                <span>Возраст ребёнка</span>
                <input
                  name="childAge"
                  type="number"
                  required
                  min={6}
                  max={17}
                  defaultValue={10}
                  className={styles.input}
                />
              </label>
              <label className={styles.consent}>
                <input name="parentalConsent" type="checkbox" required />
                <span>
                  Я законный представитель и даю{' '}
                  <a href="/legal/parental-consent" target="_blank" rel="noreferrer">
                    согласие на обработку данных ребёнка
                  </a>{' '}
                  в обучающем режиме. Ребёнок не видит реальные суммы и не совершает реальных сделок.
                </span>
              </label>
              <div className={styles.formActions}>
                <Button type="submit" variant="primary" size="sm" loading={busy} loadingText="Создаём…">
                  Создать
                </Button>
              </div>
            </form>
          ) : null}

          {feedback ? (
            <p className={feedback.kind === 'ok' ? styles.feedbackOk : styles.feedbackError} role="status">
              {feedback.text}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Card padding="none">
        <CardHeader
          title="Тариф"
          subtitle="Free хватает для одного портфеля; Pro открывает брокеров, прогноз и полные курсы для ребёнка"
        />
        <CardBody>
          <PlanPicker {...plan} />
        </CardBody>
      </Card>

      {pending ? <p className={styles.hint}>Обновляем данные…</p> : null}

      <Card>
        <CardHeader
          title="Документы и согласия"
          subtitle="Что вы подписали и на какую редакцию — с датой и IP в журнале согласий"
        />
        <CardBody>
          <div className={styles.legalLinks}>
            <a href="/legal/pd-consent">Согласие на обработку ПД</a>
            <a href="/legal/terms">Пользовательское соглашение</a>
            <a href="/legal/offer">Оферта подписки</a>
            <a href="/legal/broker-consent">Согласие на подключение брокера</a>
            <a href="/legal/privacy">Политика конфиденциальности</a>
            <a href="/legal/cookies">Cookie и аналитика</a>
          </div>
          <p className={styles.hint}>
            Отозвать согласие на обработку данных можно письмом на адрес из политики: обработка прекратится, данные
            будут удалены, кроме документов о платежах, которые мы обязаны хранить по закону.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}

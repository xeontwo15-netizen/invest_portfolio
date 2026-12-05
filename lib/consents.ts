/**
 * Фиксация согласий и отзывов.
 *
 * Зачем отдельный модуль: согласие — юридический факт, а не UI-галочка. Здесь
 * одна точка, которая пишет в audit_log тип согласия, версию документа, IP и
 * того, о ком согласие дано (для родительского — ребёнок). Если запись не
 * удалась, вызывающий код решает сам: для детского аккаунта и подключения
 * брокера это причина отказать, для косметических случаев — нет.
 */

import type { ConsentType, UserRole } from '@prisma/client';

import {
  consentDocumentVersion,
  CONSENT_DOCUMENTS,
  type ConsentKey,
} from '@/lib/legal/documents';
import { auditRequest } from '@/lib/security/audit';

/** Подписи для интерфейса и для читаемости журнала. */
export const CONSENT_LABELS: Record<ConsentKey, string> = {
  personal_data: 'Обработка персональных данных',
  broker_connection: 'Подключение брокера и запрос данных',
  broker_report: 'Разбор загруженного отчёта брокера',
  parental_child: 'Родительское согласие на детский аккаунт',
  payment_terms: 'Оферта подписки и правила оплаты',
  cookie: 'Cookie и аналитика',
};

export type ConsentContext = {
  request: Request;
  user: { id: string; role: UserRole };
  /** О ком согласие: для parental_child — идентификатор ребёнка. */
  subjectUserId?: string | null;
  metadata?: Record<string, unknown> | null;
};

/**
 * Записать согласие. Возвращает версию документа, на которую согласились, —
 * её же показываем в интерфейсе («вы согласились с редакцией 1.0 от 05.12.2026»).
 */
export async function recordConsent(
  consent: ConsentKey,
  context: ConsentContext,
): Promise<{ consent: ConsentKey; version: string }> {
  const version = consentDocumentVersion(consent);

  await auditRequest(context.request, {
    userId: context.user.id,
    actorRole: context.user.role,
    action: 'consent_recorded',
    consentType: consent satisfies ConsentType,
    documentVersion: version,
    subjectUserId: context.subjectUserId ?? null,
    metadata: {
      document: CONSENT_DOCUMENTS[consent],
      ...context.metadata,
    },
  });

  return { consent, version };
}

/**
 * Отзыв согласия (152-ФЗ, ст. 9 ч. 2). Сам отзыв данных — отдельная операция
 * (удаление токена, отвязка ребёнка); здесь мы только фиксируем юридический
 * факт с той же версией документа, по которой согласие было выдано.
 */
export async function recordConsentWithdrawal(
  consent: ConsentKey,
  context: ConsentContext,
): Promise<{ consent: ConsentKey; version: string }> {
  const version = consentDocumentVersion(consent);

  await auditRequest(context.request, {
    userId: context.user.id,
    actorRole: context.user.role,
    action: 'consent_withdrawn',
    consentType: consent satisfies ConsentType,
    documentVersion: version,
    subjectUserId: context.subjectUserId ?? null,
    metadata: {
      document: CONSENT_DOCUMENTS[consent],
      ...context.metadata,
    },
  });

  return { consent, version };
}

/** Проверка, что клиент прислал известный тип согласия. */
export function isConsentKey(value: unknown): value is ConsentKey {
  return typeof value === 'string' && value in CONSENT_LABELS;
}

/**
 * Журнал чувствительных действий (audit_log).
 *
 * Пишем только те события, где важна доказуемость: пользователь отдал токен
 * брокера, загрузил отчёт, создал детский аккаунт, упёрся в лимит. В записи
 * нет ни токенов, ни содержимого отчётов — только метаданные через
 * `redactValue` (маска счёта, размер файла, имя брокера).
 *
 * Главное правило: запись в журнал НЕ должна ломать основной запрос. Если БД
 * недоступна, мы теряем строку журнала, но пользователь всё равно получает
 * ответ; такой случай печатается в лог сервера (без секретов).
 */

import { Prisma } from '@prisma/client';
import type { AuditAction, Broker, ConsentType, UserRole } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { redactValue, safeError } from '@/lib/security/redact';

export type AuditEntry = {
  userId: string | null;
  actorRole: UserRole;
  action: AuditAction;
  broker?: Broker | null;
  connectionId?: string | null;
  /** Согласия: что подтвердили, на какую редакцию и о ком (ребёнок). */
  consentType?: ConsentType | null;
  documentVersion?: string | null;
  subjectUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
};

/**
 * IP клиента.
 *
 * За Yandex Cloud (и nginx) реальный адрес приходит в `X-Forwarded-For`, причём
 * первый элемент — клиент, остальные — прокси. Заголовок подделывается
 * клиентом, поэтому это «best effort» для журнала, а не для авторизации:
 * полагаться на IP в решениях о доступе нельзя.
 */
export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim().slice(0, 64);
  return null;
}

/** User-Agent обрезаем: он нужен для разбора инцидента, а не целиком. */
export function userAgentOf(request: Request): string | null {
  const ua = request.headers.get('user-agent');
  return ua ? ua.slice(0, 200) : null;
}

/**
 * Записать событие. Никогда не бросает: журнал — не причина отказать клиенту.
 */
export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId,
        actorRole: entry.actorRole,
        action: entry.action,
        broker: entry.broker ?? null,
        connectionId: entry.connectionId ?? null,
        consentType: entry.consentType ?? null,
        documentVersion: entry.documentVersion ?? null,
        subjectUserId: entry.subjectUserId ?? null,
        ip: entry.ip ?? null,
        userAgent: entry.userAgent ?? null,
        metadata: entry.metadata
          ? (redactValue(entry.metadata) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  } catch (error) {
    // Намеренно не логируем metadata: даже после редакции это лишний риск.
    console.error('[audit] не удалось записать событие', {
      action: entry.action,
      error: safeError(error),
    });
  }
}

/**
 * Записать событие с данными запроса (IP, User-Agent) — самый частый случай.
 */
export async function auditRequest(
  request: Request,
  entry: Omit<AuditEntry, 'ip' | 'userAgent'>,
): Promise<void> {
  await writeAuditLog({
    ...entry,
    ip: clientIp(request),
    userAgent: userAgentOf(request),
  });
}

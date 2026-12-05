import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { AuthError } from '@/lib/rbac';
import { brokerErrorStatus, isBrokerError } from '@/lib/brokers/errors';
import { PaymentError, paymentErrorStatus } from '@/lib/payments/errors';
import { safeError } from '@/lib/security/redact';

/**
 * Единый контракт ошибок API:
 *   { error: { code, message, details? } }
 * Коды: unauthorized | forbidden | validation_error | not_found | conflict | internal
 */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export function jsonError(status: number, code: string, message: string, details?: unknown, headers?: Record<string, string>): NextResponse<ApiErrorBody> {
  return NextResponse.json({ error: { code, message, details } }, { status, headers });
}

/**
 * Ошибка уровня API с произвольным статусом (404/400/501…).
 *
 * AuthError отвечает только за 401/403 — этого мало для «подключение не
 * найдено» или «брокер не поддерживает операцию». ApiError закрывает остальное,
 * чтобы роуты не собирали NextResponse руками.
 *
 * `headers` нужен для 429: клиенту обязательно нужен Retry-After, иначе он
 * начнёт долбить эндпоинт в цикле и получит ещё более длинную блокировку.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse<{ data: T }> {
  return NextResponse.json({ data }, init);
}

/** Оборачивает route handler: превращает известные исключения в 4xx. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<NextResponse>) {
  return async (...args: Args): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof AuthError) {
        return jsonError(error.status, error.status === 401 ? 'unauthorized' : 'forbidden', error.message);
      }
      if (error instanceof ApiError) {
        return jsonError(error.status, error.code, error.message, error.details, error.headers);
      }
      if (error instanceof ZodError) {
        return jsonError(422, 'validation_error', 'Некорректные данные', error.flatten());
      }
      if (error instanceof PaymentError) {
        // Провайдер платежей ответил отказом или недоступен: отдаём его код и
        // статус (402 «карта отклонена» клиент умеет показывать отдельно).
        return jsonError(paymentErrorStatus(error), error.code, error.message, error.details);
      }
      if (isBrokerError(error)) {
        // Ошибка внешнего API брокера — это не сбой нашего приложения:
        // отдаём 401/429/501/502/504 и машинный код, чтобы UI выбрал лечение.
        return jsonError(brokerErrorStatus(error), error.code, error.message, {
          retryable: error.retryable,
          ...(error.details === undefined ? {} : { details: error.details }),
        });
      }
      // Prisma-ошибки: в `meta` могут быть значения полей (в том числе
      // зашифрованные токены и суммы), поэтому наружу отдаём только код поля.
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          const target = error.meta && typeof error.meta === 'object' ? error.meta.target : undefined;
          return jsonError(409, 'conflict', 'Запись с такими уникальными полями уже существует', {
            fields: target,
          });
        }
        if (error.code === 'P2025') {
          return jsonError(404, 'not_found', 'Объект не найден');
        }
        if (error.code === 'P2003') {
          return jsonError(409, 'conflict', 'Нарушена ссылочная целостность (есть связанные записи)');
        }
      }
      // Логируем только тип и сообщение: стек и параметры Prisma в лог не идут.
      console.error('[api] unhandled error', safeError(error));
      return jsonError(500, 'internal', 'Внутренняя ошибка сервера');
    }
  };
}

/** Пагинация: page с 1, limit максимум 200. */
export function parsePagination(url: URL): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? '50', 10) || 50;
  const limit = Math.min(200, Math.max(1, rawLimit));
  return { page, limit, skip: (page - 1) * limit };
}

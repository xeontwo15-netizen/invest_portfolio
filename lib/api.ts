import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { AuthError } from '@/lib/rbac';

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

export function jsonError(status: number, code: string, message: string, details?: unknown): NextResponse<ApiErrorBody> {
  return NextResponse.json({ error: { code, message, details } }, { status });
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
      if (error instanceof ZodError) {
        return jsonError(422, 'validation_error', 'Некорректные данные', error.flatten());
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          return jsonError(409, 'conflict', 'Запись с такими уникальными полями уже существует', error.meta);
        }
        if (error.code === 'P2025') {
          return jsonError(404, 'not_found', 'Объект не найден');
        }
        if (error.code === 'P2003') {
          return jsonError(409, 'conflict', 'Нарушена ссылочная целостность (есть связанные записи)');
        }
      }
      console.error('[api] unhandled error', error);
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

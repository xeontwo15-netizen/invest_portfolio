import type { BrokerConnection } from '@prisma/client';
import { NextResponse } from 'next/server';

import { ApiError, jsonError, jsonOk } from '@/lib/api';
import { requireRole } from '@/lib/rbac';
import { BrokerError, brokerErrorStatus } from '@/lib/brokers/errors';
import { BROKERS, createAdapter, isApiBroker } from '@/lib/brokers/registry';
import { brokerKindOf, credentialsFromConnection, loadConnectionForBroker } from '@/lib/brokers/connections';
import type { BrokerAdapter, BrokerKind, BrokerResult } from '@/lib/brokers/types';

/**
 * Общая часть всех роутов `/api/brokers/*`.
 *
 * Здесь зафиксированы три правила, которые нельзя повторять в каждом файле:
 *   1. брокерские операции доступны только parent/admin — ребёнок не должен
 *      видеть реальные деньги и тем более дёргать API от имени родителя;
 *   2. токен расшифровывается ровно один раз и передаётся только адаптеру;
 *   3. наружу всегда уходит BrokerResult-конверт: либо данные (+метка кеша),
 *      либо код ошибки брокера, а не stacktrace.
 */

export const APP_NAME = process.env.BROKER_APP_NAME ?? 'invest-tracker';

export type AdapterContext = {
  kind: BrokerKind;
  connection: BrokerConnection;
  adapter: BrokerAdapter;
  userId: string;
};

export function brokerFromParam(raw: string): BrokerKind {
  const found = BROKERS.find((broker) => broker.kind === raw);
  if (!found) throw new ApiError(404, 'not_found', `Брокер «${raw}» не поддерживается`);
  return found.kind;
}

/**
 * Готовит адаптер для запроса. Бросает AuthError/BrokerError — их превращает
 * в HTTP `route()` из lib/api.ts.
 */
export async function adapterContext(rawBroker: string, connectionId: string): Promise<AdapterContext> {
  const kind = brokerFromParam(rawBroker);
  if (!isApiBroker(kind)) {
    throw new BrokerError(
      'unsupported',
      `У «${rawBroker}» нет API: загрузите отчёт через /api/brokers/reports/preview`,
      { retryable: false },
    );
  }

  const user = await requireRole(['parent', 'admin']);
  const connection = await loadConnectionForBroker(user.id, connectionId, kind);
  const adapter = createAdapter(kind, {
    credentials: credentialsFromConnection(connection),
    connectionId: connection.id,
    appName: APP_NAME,
  });

  return { kind, connection, adapter, userId: user.id };
}

/**
 * Адаптеры возвращают BrokerResult, но ошибку бросают исключением (так их
 * проще писать). Для кеша нужны «чистые» данные, поэтому разворачиваем конверт
 * и заново бросаем ошибку — её поймает withSnapshotCache и положит рядом кеш.
 */
export function unwrap<T>(result: BrokerResult<T>): T {
  if (result.success) return result.data;
  throw new BrokerError(result.code ?? 'upstream', result.error);
}

/** Единый ответ: успех с данными либо типизированная ошибка брокера. */
export function brokerResponse<T>(result: BrokerResult<T>): NextResponse {  if (result.success) return jsonOk(result);

  const status = brokerErrorStatus(new BrokerError(result.code ?? 'upstream', result.error));
  return jsonError(status, result.code ?? 'broker_error', result.error, {
    retryable: result.retryable,
    ...(result.cachedAt ? { cachedAt: result.cachedAt, cached: true } : {}),
  });
}

/** Ответ для отказа брокера-парсера: подсказываем следующий шаг, а не 500. */
export function parserOnlyResponse(rawBroker: string): NextResponse {
  const kind = brokerKindOf({ broker: rawBroker as BrokerConnection['broker'] });
  return jsonError(501, 'parser_only', `«${rawBroker}» подключается загрузкой отчёта, а не по API`, {
    broker: kind,
    previewEndpoint: '/api/brokers/reports/preview',
  });
}

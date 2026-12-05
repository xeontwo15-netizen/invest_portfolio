import type { Prisma, SnapshotKind } from '@prisma/client';

import { type CachedFallback, toBrokerResult } from '@/lib/brokers/errors';
import type { BrokerResult } from '@/lib/brokers/types';
import { prisma } from '@/lib/prisma';

/**
 * Кеш последних успешных снимков брокера.
 *
 * Задача ровно одна: когда API лежит (а у T-Invest/Финам это нормальная
 * ситуация, а не авария), интерфейс показывает данные с прошлого синка и
 * подпись «данные на 05.12». Поэтому кеш — не оптимизация производительности,
 * а часть UX-контракта.
 *
 * Храним по паре (connectionId, kind), держим последние KEEP_PER_KIND записей:
 * этого хватает, чтобы посмотреть историю падений, и не растёт бесконечно.
 */

const KEEP_PER_KIND = 5;

export async function readSnapshot<T>(
  connectionId: string,
  kind: SnapshotKind,
): Promise<CachedFallback<T> | null> {
  const snapshot = await prisma.brokerSnapshot.findFirst({
    where: { connectionId, kind },
    orderBy: { fetchedAt: 'desc' },
    select: { payload: true, fetchedAt: true },
  });
  if (!snapshot) return null;
  return { data: snapshot.payload as unknown as T, fetchedAt: snapshot.fetchedAt.toISOString() };
}

export async function saveSnapshot<T>(connectionId: string, kind: SnapshotKind, items: T): Promise<void> {
  const payload = items as unknown;
  const itemCount = Array.isArray(items) ? items.length : 1;
  try {
    await prisma.$transaction([
      prisma.brokerSnapshot.create({
        data: {
          connectionId,
          kind,
          payload: payload as Prisma.InputJsonValue,
          itemCount,
        },
      }),
      prisma.brokerConnection.update({
        where: { id: connectionId },
        data: { lastSyncedAt: new Date(), status: 'active' },
      }),
    ]);

    // Чистим хвост: оставляем KEEP_PER_KIND последних снимков этого вида.
    const stale = await prisma.brokerSnapshot.findMany({
      where: { connectionId, kind },
      orderBy: { fetchedAt: 'desc' },
      skip: KEEP_PER_KIND,
      select: { id: true },
    });
    if (stale.length > 0) {
      await prisma.brokerSnapshot.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
    }
  } catch (error) {
    // Кеш не имеет права ломать успешный ответ брокера — только пишем в лог.
    console.warn('[brokers.cache] не удалось сохранить снимок', error);
  }
}

/**
 * Обёртка «живой запрос + фолбэк на снимок». Ею пользуются API-роуты, чтобы
 * адаптер оставался чистым (только HTTP и маппинг).
 */
export async function withSnapshotCache<T>(
  connectionId: string | undefined,
  kind: SnapshotKind,
  loader: () => Promise<T>,
): Promise<BrokerResult<T>> {
  try {
    const data = await loader();
    const fetchedAt = new Date().toISOString();
    if (connectionId) await saveSnapshot(connectionId, kind, data);
    return { success: true, data, fetchedAt };
  } catch (error) {
    const cached = connectionId ? await readSnapshot<T>(connectionId, kind).catch(() => null) : null;
    return toBrokerResult<T>(error, cached);
  }
}

/** Пометить подключение как сломанное, не затирая причину прошлых ошибок. */
export async function markConnectionBroken(connectionId: string, expired: boolean): Promise<void> {
  await prisma.brokerConnection
    .update({ where: { id: connectionId }, data: { status: expired ? 'expired' : 'error' } })
    .catch(() => undefined);
}

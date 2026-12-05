import { ApiError } from '@/lib/api';
import { decryptSecret, encryptSecret } from '@/lib/encryption';
import { prisma } from '@/lib/prisma';
import { BrokerError } from '@/lib/brokers/errors';
import type { BrokerCredentials, BrokerKind } from '@/lib/brokers/types';
import type { CreateBrokerConnectionInput } from '@/lib/validation';
import type { BrokerConnection } from '@prisma/client';

/**
 * Работа с BrokerConnection: расшифровка токенов и проверки владельца.
 *
 * Инварианты, которые держит этот модуль:
 *   - наружу (в API-ответе, логе, тексте исключения) токен не попадает никогда;
 *   - подключение всегда ищется вместе с userId: чужой connectionId даёт 404, а
 *     не 403 — не подтверждаем существование чужой записи;
 *   - расшифровка происходит только на сервере и только в момент вызова
 *     адаптера, plaintext не кешируется и не возвращается в JSON.
 */

export function brokerKindOf(connection: Pick<BrokerConnection, 'broker'>): BrokerKind {
  // enum Broker в Prisma и BrokerKind в слое адаптеров совпадают по значениям;
  // приведение явное, чтобы TypeScript не «разрешал» лишнего при расширении.
  return connection.broker as BrokerKind;
}

export async function loadConnection(userId: string, connectionId: string): Promise<BrokerConnection> {
  const connection = await prisma.brokerConnection.findFirst({ where: { id: connectionId, userId } });
  if (!connection) {
    throw new ApiError(404, 'not_found', 'Подключение брокера не найдено');
  }
  return connection;
}

/**
 * Загружает подключение и проверяет, что брокер из URL совпадает с сохранённым:
 * иначе `/api/brokers/tinkoff/portfolio?connectionId=<alor>` дал бы
 * непредсказуемое поведение (и лишний запрос к чужому API).
 */
export async function loadConnectionForBroker(
  userId: string,
  connectionId: string,
  expected: BrokerKind,
): Promise<BrokerConnection> {
  const connection = await loadConnection(userId, connectionId);
  if (brokerKindOf(connection) !== expected) {
    throw new ApiError(
      400,
      'bad_request',
      `Подключение относится к брокеру «${connection.broker}», а не «${expected}»`,
    );
  }
  return connection;
}

/**
 * Достаёт расшифрованные креды. Ошибка расшифровки — это не «сбой сети»:
 * пользователю нужно переподключить брокера, поэтому 401, а не 502.
 */
export function credentialsFromConnection(connection: BrokerConnection): BrokerCredentials {
  let token: string;
  try {
    token = decryptSecret(connection.encryptedToken);
  } catch (error) {
    throw new BrokerError(
      'auth',
      'Не удалось расшифровать ключ API (изменился BROKER_ENCRYPTION_KEY?). Подключите брокера заново.',
      { retryable: false, cause: error },
    );
  }

  let refreshToken: string | undefined;
  if (connection.encryptedRefreshToken) {
    try {
      refreshToken = decryptSecret(connection.encryptedRefreshToken);
    } catch {
      // refresh-токен не критичен: адаптер попробует только access-токен.
      refreshToken = undefined;
    }
  }

  return {
    token,
    ...(refreshToken ? { refreshToken } : {}),
    ...(connection.externalAccountId ? { accountId: connection.externalAccountId } : {}),
  };
}

/**
 * Регистрирует (или пере-авторизует) подключение. Токены шифруются сразу:
 * plaintext не живёт дольше этой функции.
 */
export async function registerConnection(
  userId: string,
  input: CreateBrokerConnectionInput,
): Promise<BrokerConnection> {
  const encryptedToken = encryptSecret(input.token);
  const encryptedRefreshToken = input.refreshToken ? encryptSecret(input.refreshToken) : null;

  const existing = await prisma.brokerConnection.findFirst({
    where: {
      userId,
      broker: input.broker,
      externalAccountId: input.accountId ?? null,
    },
  });

  if (existing) {
    // Повторное подключение того же счёта — пере-авторизация, а не дубль.
    return prisma.brokerConnection.update({
      where: { id: existing.id },
      data: { encryptedToken, encryptedRefreshToken, status: 'active' },
    });
  }

  return prisma.brokerConnection.create({
    data: {
      userId,
      broker: input.broker,
      externalAccountId: input.accountId ?? null,
      encryptedToken,
      encryptedRefreshToken,
      status: 'active',
    },
  });
}

export async function markConnectionSuccess(connectionId: string): Promise<void> {
  await prisma.brokerConnection
    .update({ where: { id: connectionId }, data: { status: 'active', lastSyncedAt: new Date() } })
    .catch(() => undefined);
}

/**
 * Помечает подключение проблемным. Токен не удаляем: при 'expired' пользователь
 * пере-авторизуется и не потеряет кеш «данные на вчера»; UI отличит истёкший
 * токен от общей ошибки.
 */
export async function markConnectionFailure(
  connectionId: string,
  status: 'expired' | 'revoked' | 'error' = 'error',
): Promise<void> {
  await prisma.brokerConnection.update({ where: { id: connectionId }, data: { status } }).catch(() => {
    // Подключение могли удалить параллельно — не повод валить запрос.
  });
}

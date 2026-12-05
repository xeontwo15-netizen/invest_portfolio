import { jsonOk, route } from '@/lib/api';
import { assertBrokerLimit } from '@/lib/limits';
import { registerConnection } from '@/lib/brokers/connections';
import { BROKERS, brokerMeta } from '@/lib/brokers/registry';
import type { BrokerKind } from '@/lib/brokers/types';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { maskAccountNumber } from '@/lib/security/redact';
import { createBrokerConnectionSchema } from '@/lib/validation';
import type { Broker } from '@prisma/client';

export const dynamic = 'force-dynamic';

/**
 * Подключения брокеров.
 *
 * GET  — список подключений пользователя + справочник доступных брокеров.
 * POST — подключить/пере-авторизовать счёт. Токен шифруется в БД и в ответ не
 *        попадает ни в каком виде.
 */

const PUBLIC_FIELDS = {
  id: true,
  broker: true,
  externalAccountId: true,
  status: true,
  connectedAt: true,
  lastSyncedAt: true,
  expiresAt: true,
} as const;

export const GET = route(async () => {
  const user = await requireRole(['parent', 'admin']);

  const items = await prisma.brokerConnection.findMany({
    where: { userId: user.id },
    select: PUBLIC_FIELDS,
    orderBy: { connectedAt: 'desc' },
  });

  return jsonOk({
    items: items.map((item) => ({ ...item, meta: brokerMeta(item.broker as BrokerKind) })),
    available: BROKERS,
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = createBrokerConnectionSchema.parse(await req.json());

  // Free: одно подключение (остальные брокеры — на Pro). Проверка до записи
  // токена, чтобы не платить за неудачную попытку.
  await assertBrokerLimit(user.id);

  // Согласие уже проверено схемой (z.literal(true)). Фиксируем его ДО записи
  // токена: если запись в журнал не удалась, пользователь всё равно получит
  // подключение, но событие будет видно в логе сервера (writeAuditLog не бросает).
  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'broker_token_shared',
    broker: body.broker as Broker,
    metadata: {
      // Никакого токена: только факт, брокер и маска счёта.
      account: maskAccountNumber(body.accountId ?? null),
      hasRefreshToken: Boolean(body.refreshToken),
      sandbox: Boolean(body.baseUrl),
    },
  });

  const connection = await registerConnection(user.id, body);

  return jsonOk(
    {
      id: connection.id,
      broker: connection.broker,
      externalAccountId: connection.externalAccountId,
      status: connection.status,
      connectedAt: connection.connectedAt,
      lastSyncedAt: connection.lastSyncedAt,
      expiresAt: connection.expiresAt,
      meta: brokerMeta(connection.broker as BrokerKind),
    },
    { status: 201 },
  );
});

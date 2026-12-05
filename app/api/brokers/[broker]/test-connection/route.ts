import { jsonOk, route } from '@/lib/api';
import { markConnectionFailure, markConnectionSuccess } from '@/lib/brokers/connections';
import { adapterContext } from '@/lib/brokers/route-helpers';
import { requireRole } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { enforceRateLimit } from '@/lib/security/guards';

export const dynamic = 'force-dynamic';

/**
 * POST /api/brokers/[broker]/test-connection?connectionId=...
 *
 * Проверка живости учётных данных БЕЗ загрузки портфеля: у T-Invest это один
 * дешёвый вызов GetAccounts, у ALOR — обмен refresh-токена.
 *
 * Возвращаем 200 с `{ ok: false, message }`, даже если брокер недоступен:
 * «связи нет» — это ожидаемое состояние, а не ошибка запроса. Исключение —
 * неверный/просроченный токен: он помечает подключение как `expired`.
 */
export const POST = route(async (req: Request, context: { params: { broker: string } }) => {
  const user = await requireRole(['parent', 'admin']);
  await enforceRateLimit(req, 'brokers', user);

  const url = new URL(req.url);
  const connectionId = url.searchParams.get('connectionId');
  if (!connectionId) {
    return jsonOk({ ok: false, message: 'Нужен connectionId: подключение брокера не указано' }, { status: 400 });
  }

  const { adapter, connection } = await adapterContext(context.params.broker, connectionId);
  const ok = await adapter.testConnection();

  // Проверка связи — это обращение к API брокера от имени пользователя,
  // поэтому событие фиксируем (в отличие от чтения портфеля: иначе журнал
  // превратится в ленту каждого открытия экрана).
  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'broker_sync',
    broker: connection.broker,
    connectionId: connection.id,
    metadata: { operation: 'test-connection', ok },
  });

  if (ok) {
    await markConnectionSuccess(connection.id);
    return jsonOk({ ok: true, broker: connection.broker, checkedAt: new Date().toISOString() });
  }

  await markConnectionFailure(connection.id, 'error');
  return jsonOk({
    ok: false,
    broker: connection.broker,
    checkedAt: new Date().toISOString(),
    message:
      'Брокер не подтвердил доступ. Проверьте ключ API и срок его действия; если токен истёк — подключите счёт заново.',
  });
});

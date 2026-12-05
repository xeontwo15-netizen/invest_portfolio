import { jsonOk, route } from '@/lib/api';
import { withSnapshotCache, markConnectionBroken } from '@/lib/brokers/cache';
import type { BrokerAsset } from '@/lib/brokers/types';
import { adapterContext, brokerResponse, unwrap } from '@/lib/brokers/route-helpers';
import { requireRole } from '@/lib/rbac';
import { enforceRateLimit } from '@/lib/security/guards';

export const dynamic = 'force-dynamic';

/**
 * GET /api/brokers/[broker]/portfolio?connectionId=...
 *
 * Ответ — всегда BrokerResult:
 *   { success: true,  data: BrokerAsset[], fetchedAt }
 *   { success: false, error, code, retryable, cachedData?, cachedAt? }
 *
 * Если брокер недоступен, но вчерашний снимок есть — отдаём его с `cached: true`
 * и `cachedAt`. Это и есть «данные на вчера» из требований: экран не пустеет.
 */
export const GET = route(async (req: Request, context: { params: { broker: string } }) => {
  const user = await requireRole(['parent', 'admin']);
  await enforceRateLimit(req, 'brokers', user);

  const url = new URL(req.url);
  const connectionId = url.searchParams.get('connectionId');
  if (!connectionId) {
    return jsonOk(
      { success: false, error: 'Не указано подключение брокера (connectionId)', code: 'config', retryable: false },
      { status: 400 },
    );
  }

  const { adapter, connection } = await adapterContext(context.params.broker, connectionId);

  const result = await withSnapshotCache<BrokerAsset[]>(connection.id, 'portfolio', async () =>
    unwrap(await adapter.fetchPortfolio()),
  );

  if (!result.success) {
    await markConnectionBroken(connection.id, result.code === 'auth');
  }

  return brokerResponse(result);
});

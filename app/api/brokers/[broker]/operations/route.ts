import { jsonOk, route } from '@/lib/api';
import { markConnectionBroken, withSnapshotCache } from '@/lib/brokers/cache';
import type { BrokerCashflow } from '@/lib/brokers/types';
import { adapterContext, brokerResponse, unwrap } from '@/lib/brokers/route-helpers';
import { requireRole } from '@/lib/rbac';
import { enforceRateLimit } from '@/lib/security/guards';
import { ZodError } from 'zod';

export const dynamic = 'force-dynamic';

/**
 * GET /api/brokers/[broker]/operations?connectionId=...&from=YYYY-MM-DD&to=YYYY-MM-DD
 *
 * Операции (дивиденды, купоны, комиссии, ввод/вывод) за период. Период
 * по умолчанию — последние 90 дней: у T-Invest и Финама длинные выборки
 * отдают 429, а пользователю для начала хватает квартала.
 */

const DEFAULT_WINDOW_DAYS = 90;
const MAX_WINDOW_DAYS = 366 * 3;

function parseDateParam(value: string | null, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new ZodError([
      { code: 'custom', path: ['date'], message: `Не разобрана дата «${value}» (ожидается YYYY-MM-DD)` },
    ]);
  }
  return parsed;
}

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

  const now = new Date();
  const to = parseDateParam(url.searchParams.get('to'), now);
  const from = parseDateParam(url.searchParams.get('from'), new Date(to.getTime() - DEFAULT_WINDOW_DAYS * 86_400_000));

  if (from.getTime() > to.getTime()) {
    return jsonOk(
      { success: false, error: 'Период задан наоборот: from позже to', code: 'config', retryable: false },
      { status: 400 },
    );
  }
  if (to.getTime() - from.getTime() > MAX_WINDOW_DAYS * 86_400_000) {
    return jsonOk(
      {
        success: false,
        error: 'Период больше 3 лет: брокеры отвечают на такие запросы ошибкой. Разбейте на части.',
        code: 'config',
        retryable: false,
      },
      { status: 400 },
    );
  }

  const { adapter, connection } = await adapterContext(context.params.broker, connectionId);

  const result = await withSnapshotCache<BrokerCashflow[]>(connection.id, 'operations', async () =>
    unwrap(await adapter.fetchOperations(from, to)),
  );

  if (!result.success) {
    await markConnectionBroken(connection.id, result.code === 'auth');
  }

  return brokerResponse(result);
});

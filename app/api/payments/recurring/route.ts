import { NextResponse } from 'next/server';
import { runBillingTick } from '@/lib/payments/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Автопродление: один тик раз в час по расписанию (cron на VM или Cloud
 * Functions timer). Не вебхук: ЮKassa сама ничего не списывает, повторные
 * списания инициируем мы.
 *
 * Защита — общий секрет в заголовке `x-cron-secret`. Сравнение
 * `timingSafeEqual`, чтобы по времени ответа нельзя было подобрать секрет.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.PAYMENTS_CRON_SECRET;

  if (!secret) {
    return NextResponse.json({ ok: false, error: 'cron_not_configured' }, { status: 503 });
  }

  const provided = request.headers.get('x-cron-secret') ?? '';
  if (!safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  }

  const startedAt = Date.now();
  const result = await runBillingTick();

  return NextResponse.json({
    ok: true,
    ...result,
    durationMs: Date.now() - startedAt,
    at: new Date().toISOString(),
  });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

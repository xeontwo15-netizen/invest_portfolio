import { NextResponse } from 'next/server';
import { syncPaymentFromProvider } from '@/lib/payments/service';
import { YooKassaError, yookassaConfigured } from '@/lib/payments/yookassa';

export const dynamic = 'force-dynamic';

type WebhookBody = {
  type?: string
  event?: string
  object?: { id?: string; status?: string }
};

/**
 * Вебхук ЮKassa: `payment.succeeded`, `payment.canceled`.
 *
 * Тело запроса не подписано, поэтому **статус из тела не используется** — мы
 * берём только `object.id` и перечитываем платёж по API. Так подделанный запрос
 * не может «включить Pro»: без реального платежа в магазине подтверждения нет.
 *
 * Ответ всегда 200 на всё, что мы успешно обработали: иначе ЮKassa будет
 * повторять доставку и заблокирует очередь уведомлений. Ошибку отдаём только
 * при недоступности провайдера — тогда повтор полезен.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!yookassaConfigured()) {
    // Магазин не настроен (локальная разработка) — подтверждаем получение,
    // но ничего не меняем: без ключей проверить платёж невозможно.
    return NextResponse.json({ ok: true, ignored: 'payments_not_configured' });
  }

  let body: WebhookBody;
  try {
    body = (await request.json()) as WebhookBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  const event = body.event ?? '';
  const providerPaymentId = body.object?.id;

  if (!providerPaymentId) {
    return NextResponse.json({ ok: true, ignored: 'no_payment_id' });
  }

  // Служебные события (refund.*) тариф не меняют — подтверждаем и выходим.
  if (!event.startsWith('payment.')) {
    return NextResponse.json({ ok: true, ignored: event || 'unknown_event' });
  }

  try {
    const result = await syncPaymentFromProvider(providerPaymentId);

    console.info(
      '[payments/webhook]',
      JSON.stringify({
        event,
        providerPaymentId,
        applied: result.applied,
        status: result.status,
        plan: result.plan,
        reason: result.reason ?? null,
      }),
    );

    return NextResponse.json({ ok: true, applied: result.applied, status: result.status });
  } catch (error) {
    if (error instanceof YooKassaError && error.status >= 500) {
      // Провайдер недоступен: 503 → ЮKassa повторит доставку позже.
      return NextResponse.json({ ok: false, error: 'provider_unavailable' }, { status: 503 });
    }

    console.error('[payments/webhook] failed', error instanceof Error ? error.message : 'unknown');
    // Всё остальное (например, «платёж не найден») — терминальное: повтор не
    // поможет, поэтому подтверждаем получение, чтобы не зациклить доставку.
    return NextResponse.json({ ok: true, applied: false });
  }
}

/**
 * Клиент ЮKassa: только то, что нужно тарифам — создание платежа с сохранением
 * способа оплаты, повторное списание и чтение статуса.
 *
 * Правила, которые нельзя нарушать:
 *  - секретный ключ живёт только на сервере и никогда не попадает в клиент;
 *  - данные карты мы не видим и не храним: ЮKassa отдаёт лишь маскированный
 *    `payment_method.title` («Visa 4242») и `payment_method.id` для recurring;
 *  - каждый запрос идёт с `Idempotence-Key`, иначе повтор после таймаута создаст
 *    второй платёж и второго «оплатившего» пользователя.
 *
 * Документация: https://yookassa.ru/developers/api
 */

const API_BASE = 'https://api.yookassa.ru/v3';
const TIMEOUT_MS = 15_000;

export type YooPaymentStatus = 'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled';

export type YooPayment = {
  id: string
  status: YooPaymentStatus
  paid: boolean
  amount: { value: string; currency: string }
  description?: string
  created_at?: string
  confirmation?: { type?: string; confirmation_url?: string }
  payment_method?: {
    id?: string
    type?: string
    title?: string
    saved?: boolean
  }
  cancellation_details?: { party?: string; reason?: string }
  metadata?: Record<string, string>
};

export class YooKassaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'YooKassaError';
  }
}

export function yookassaConfigured(): boolean {
  return Boolean(process.env.YOOKASSA_SHOP_ID && process.env.YOOKASSA_SECRET);
}

function authHeader(): string {
  const shopId = process.env.YOOKASSA_SHOP_ID;
  const secret = process.env.YOOKASSA_SECRET;
  if (!shopId || !secret) {
    throw new YooKassaError(503, 'payments_not_configured', 'Приём платежей не настроен (нет ключей ЮKassa)');
  }
  return `Basic ${Buffer.from(`${shopId}:${secret}`).toString('base64')}`;
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: authHeader(),
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
    });

    const payload = (await response.json().catch(() => null)) as
      | (T & { code?: string; description?: string })
      | null;

    if (!response.ok) {
      throw new YooKassaError(
        response.status,
        payload?.code ?? `http_${response.status}`,
        payload?.description ?? 'ЮKassa вернула ошибку',
      );
    }

    if (!payload) {
      throw new YooKassaError(502, 'empty_response', 'ЮKassa вернула пустой ответ');
    }

    return payload as T;
  } catch (error) {
    if (error instanceof YooKassaError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new YooKassaError(504, 'timeout', 'ЮKassa не ответила за 15 секунд');
    }
    throw new YooKassaError(502, 'network_error', 'Не удалось связаться с ЮKassa');
  } finally {
    clearTimeout(timer);
  }
}

export type CreatePaymentInput = {
  /** Сумма в рублях, «299.00» — строка, как требует API. */
  amount: string
  description: string
  returnUrl: string
  idempotenceKey: string
  /** Сохранить способ оплаты для автопродления. */
  savePaymentMethod?: boolean
  /** Сохранённый `payment_method.id` — для повторного списания по подписке. */
  paymentMethodId?: string
  metadata?: Record<string, string>
  /** Чек для 54-ФЗ (если подключён): без него ЮKassa с онлайн-кассой вернёт 400. */
  receiptEmail?: string
};

export async function createPayment(input: CreatePaymentInput): Promise<YooPayment> {
  const body: Record<string, unknown> = {
    amount: { value: input.amount, currency: 'RUB' },
    capture: true,
    description: input.description,
    metadata: input.metadata ?? {},
    confirmation: input.paymentMethodId ? undefined : { type: 'redirect', return_url: input.returnUrl },
  };

  if (input.savePaymentMethod) body.save_payment_method = true;
  if (input.paymentMethodId) body.payment_method_id = input.paymentMethodId;

  if (input.receiptEmail) {
    body.receipt = {
      customer: { email: input.receiptEmail },
      items: [
        {
          description: input.description.slice(0, 128),
          quantity: '1.00',
          amount: { value: input.amount, currency: 'RUB' },
          vat_code: 1,
          payment_mode: 'full_payment',
          payment_subject: 'service',
        },
      ],
    };
  }

  return request<YooPayment>('/payments', {
    method: 'POST',
    headers: { 'Idempotence-Key': input.idempotenceKey },
    body: JSON.stringify(body),
  });
}

export async function getPayment(paymentId: string): Promise<YooPayment> {
  return request<YooPayment>(`/payments/${encodeURIComponent(paymentId)}`, { method: 'GET' });
}

/** Отмена ещё не оплаченного платежа (pending) — чтобы не висел «в ожидании». */
export async function cancelPayment(paymentId: string, idempotenceKey: string): Promise<YooPayment> {
  return request<YooPayment>(`/payments/${encodeURIComponent(paymentId)}/cancel`, {
    method: 'POST',
    headers: { 'Idempotence-Key': idempotenceKey },
    body: JSON.stringify({}),
  });
}

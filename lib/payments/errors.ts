/**
 * Ошибки платежей отдельным модулем: их нужно уметь различать и в API-обёртке,
 * и в вебхуке, и в тестах, не тянуть при этом Prisma и ЮKassa.
 */

export class PaymentError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'PaymentError';
  }
}

/**
 * Осмысленный HTTP-код для клиента.
 *
 * 400 — «не тот тариф», 402 — карта отклонена (пользователь может попробовать
 * другую), 409 — платёж уже в другом состоянии, 502/504 — проблемы на стороне
 * провайдера, и только реально наша поломка остаётся 500.
 */
export function paymentErrorStatus(error: PaymentError): number {
  if (error.status >= 400 && error.status <= 599) return error.status;
  return 502;
}

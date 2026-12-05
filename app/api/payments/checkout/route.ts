import { z } from 'zod';
import { jsonOk, route } from '@/lib/api';
import { startCheckout } from '@/lib/payments/service';
import { PaymentError } from '@/lib/payments/errors';
import { yookassaConfigured } from '@/lib/payments/yookassa';
import { requireRole } from '@/lib/rbac';
import { enforceRateLimit } from '@/lib/security/guards';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const checkoutSchema = z.object({
  interval: z.enum(['month', 'year']).default('month'),
});

/**
 * Создание платежа. Тариф меняет только вебхук: клиент получает ссылку на
 * оплату, но не может включить себе Pro ответом этого роута.
 */
export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  const body = checkoutSchema.parse(await req.json().catch(() => ({})));

  if (!yookassaConfigured()) {
    throw new PaymentError(503, 'payments_not_configured', 'Приём платежей пока не подключён');
  }

  await enforceRateLimit(req, 'payments', user);

  const checkout = await startCheckout({
    userId: user.id,
    interval: body.interval,
    email: user.email,
  });

  return jsonOk(
    {
      paymentId: checkout.paymentId,
      amount: checkout.amount,
      confirmationUrl: checkout.confirmationUrl,
      status: checkout.status,
    },
    { status: 201 },
  );
});

/** История последних платежей — для блока «Тариф» в настройках. */
export const GET = route(async () => {
  const user = await requireRole(['parent', 'admin']);

  const payments = await prisma.payment.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      amount: true,
      status: true,
      interval: true,
      description: true,
      methodTitle: true,
      paidAt: true,
      createdAt: true,
    },
  });

  return jsonOk({
    payments: payments.map((payment) => ({
      id: payment.id,
      amount: Number(payment.amount),
      status: payment.status,
      interval: payment.interval,
      description: payment.description,
      methodTitle: payment.methodTitle,
      paidAt: payment.paidAt?.toISOString() ?? null,
      createdAt: payment.createdAt.toISOString(),
    })),
  });
});

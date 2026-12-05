import { z } from 'zod';

/** Zod-схемы входных данных API. Единственный источник правды для валидации. */

export const currencySchema = z.enum(['RUB', 'USD', 'EUR', 'CNY', 'KZT', 'GBP', 'CHF', 'HKD']);

export const assetTypeSchema = z.enum([
  'stock',
  'bond',
  'etf',
  'crypto',
  'deposit',
  'realty',
  'metal',
  'loan_given',
  'pension',
  'structured',
  'other',
]);

export const assetStatusSchema = z.enum(['open', 'closed']);

export const cashflowTypeSchema = z.enum([
  'dividend',
  'coupon',
  'rent',
  'interest',
  'amortization',
  'deposit_topup',
  'withdrawal',
  'fee',
  'other',
]);

export const cashflowStatusSchema = z.enum([
  'planned',
  'expected',
  'received',
  'partially_received',
  'missed',
  'cancelled',
]);

export const cashflowRecurrenceSchema = z.enum(['none', 'monthly', 'quarterly', 'semiannual', 'annual', 'irregular']);

export const valuationSourceSchema = z.enum(['manual', 'broker', 'api', 'import']);

const decimalString = z
  .union([z.string(), z.number()])
  .refine((v) => !Number.isNaN(Number(v)), 'Ожидается число')
  .transform((v) => String(v));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате YYYY-MM-DD')
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const createPortfolioSchema = z.object({
  name: z.string().trim().min(1, 'Название обязательно').max(80),
  baseCurrency: currencySchema.default('RUB'),
  isDefault: z.boolean().optional(),
});

export const createAssetSchema = z
  .object({
    portfolioId: z.string().cuid('Нужен portfolioId'),
    type: assetTypeSchema,
    subtype: z.string().trim().max(40).optional(),
    name: z.string().trim().min(1, 'Название обязательно').max(200),
    ticker: z.string().trim().max(32).optional(),
    currency: currencySchema.default('RUB'),
    quantity: decimalString,
    unit: z.string().trim().max(16).default('pcs'),
    openedAt: isoDate,
    metadata: z.record(z.unknown()).default({}),
  })
  .superRefine((value, ctx) => {
    if (Number(value.quantity) < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: 'Количество не может быть отрицательным' });
    }
  });

export const closeAssetSchema = z.object({
  closedAt: isoDate.optional(),
});

export const createValuationSchema = z.object({
  date: isoDate,
  price: decimalString.optional(),
  value: decimalString,
  currency: currencySchema.optional(),
  source: valuationSourceSchema.default('manual'),
  commission: decimalString.optional(),
  exchangeCommission: decimalString.optional(),
});

export const createCashflowSchema = z.object({
  assetId: z.string().cuid(),
  type: cashflowTypeSchema,
  amount: decimalString,
  currency: currencySchema.optional(),
  dateExpected: isoDate,
  dateActual: isoDate.optional(),
  status: cashflowStatusSchema.default('planned'),
  recurrence: cashflowRecurrenceSchema.default('none'),
  note: z.string().trim().max(500).optional(),
});

export const updateCashflowSchema = createCashflowSchema.partial().extend({ id: z.string().cuid() });

export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type CreateValuationInput = z.infer<typeof createValuationSchema>;
export type CreateCashflowInput = z.infer<typeof createCashflowSchema>;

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

/** Брокеры, для которых есть адаптер или парсер (см. lib/brokers/registry.ts). */
export const brokerKindSchema = z.enum(['alor', 'tinkoff', 'finam', 'bcs', 'sber', 'vtb', 'alfa', 'other']);

export const createBrokerConnectionSchema = z.object({
  broker: brokerKindSchema,
  label: z.string().trim().max(80).optional(),
  /**
   * Ключ API. Для T-Invest — токен, для ALOR — refresh token, для BCS —
   * «client_id:client_secret» или готовый access token. Шифруется на сервере
   * и никогда не возвращается наружу.
   */
  token: z.string().trim().min(4, 'Ключ API обязателен').max(4000),
  refreshToken: z.string().trim().max(4000).optional(),
  accountId: z.string().trim().max(120).optional(),
  /** Переопределение базового URL (тестовый контур, sandbox). */
  baseUrl: z.string().url('Ожидается URL').max(300).optional(),
  /**
   * Явное согласие на передачу ключа. Принимаем только `true`: «не отправили
   * поле» и «отправили false» одинаково означают отказ. Подтверждение пишется
   * в audit_log (кто, когда, с какого IP, какой брокер) — без этого подключение
   * не создаётся.
   */
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Нужно подтвердить согласие на передачу ключа брокера' }),
  }),
});

/** Параметры синхронизации: от какого подключения и за какой период. */
export const brokerSyncQuerySchema = z.object({
  connectionId: z.string().cuid('Нужен connectionId'),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const columnRoleSchema = z.enum([
  'ticker',
  'isin',
  'name',
  'type',
  'currency',
  'quantity',
  'price',
  'value',
  'date',
  'operationType',
  'amount',
  'commission',
  'note',
]);

/** Правка маппинга из предпросмотра: роль колонки → заголовок в файле. */
export const columnMappingSchema = z.record(columnRoleSchema, z.string().trim().max(120));

export const reportPreviewSchema = z.object({
  broker: brokerKindSchema.optional(),
  mapping: columnMappingSchema.optional(),
});

export type CreateBrokerConnectionInput = z.infer<typeof createBrokerConnectionSchema>;


/** Создание детского аккаунта родителем (детский режим). */
export const createChildAccountSchema = z.object({
  name: z.string().trim().min(1, 'Имя обязательно').max(60),
  email: z.string().trim().toLowerCase().email('Нужен корректный email'),
  password: z.string().min(8, 'Пароль не короче 8 символов').max(72),
});

export type CreateChildAccountInput = z.infer<typeof createChildAccountSchema>;

/**
 * Результат прохождения урока ребёнком. `stars` — 0..3, `correct`/`total` —
 * сколько верно из скольких было. Валидируем и границы: ребёнок может прислать
 * что угодно из devtools, а прогресс показывается родителю.
 */
export const childProgressSchema = z.object({
  lessonId: z.string().trim().min(1, 'Нужен идентификатор урока').max(60),
  stars: z.coerce.number().int().min(0).max(3),
  correct: z.coerce.number().int().min(0).max(50),
  total: z.coerce.number().int().min(1).max(50),
});

export type ChildProgressInput = z.infer<typeof childProgressSchema>;

/** Прогресс ребёнка: свой (child) или конкретного ребёнка (parent/admin). */
export const childProgressQuerySchema = z.object({
  childId: z.string().trim().min(1).max(40).optional(),
});

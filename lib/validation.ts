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
  /** Возраст ребёнка на момент создания аккаунта — попадает в журнал согласий. */
  childAge: z.coerce
    .number()
    .int('Возраст — целое число лет')
    .min(6, 'Детский режим рассчитан на возраст от 6 лет')
    .max(17, 'Детский режим рассчитан на возраст до 18 лет'),
  /**
   * Без явного согласия законного представителя аккаунт не создаётся.
   * Проверяем именно `true`: `false`/отсутствие поля — отказ, а не «по умолчанию да».
   */
  parentalConsent: z.literal(true, {
    errorMap: () => ({ message: 'Нужно согласие законного представителя на обработку данных ребёнка' }),
  }),
});

export type CreateChildAccountInput = z.infer<typeof createChildAccountSchema>;

/** Фиксация согласия с клиента (152-ФЗ, ст. 9). */
export const consentRequestSchema = z.object({
  type: z.enum([
    'personal_data',
    'broker_connection',
    'broker_report',
    'parental_child',
    'payment_terms',
    'cookie',
  ]),
  /** Откуда пришло согласие: регистрация, баннер, настройки, подключение брокера. */
  source: z.string().trim().max(40).optional(),
});

export type ConsentRequestInput = z.infer<typeof consentRequestSchema>;

/**
 * Детский режим.
 *
 * Правило: ребёнок может присылать только «намерение» (что купить, на какую
 * сумму отложить, какой вариант ответа выбрать) — цены, проценты и правильные
 * ответы считает сервер. Поэтому здесь нет полей `price`, `ratePercent`
 * для сделок и нет правильных ответов для квиза.
 */

/** Тикеры, которые есть в учебном магазине (см. lib/moex.ts). */
export const demoTickerSchema = z.enum(['SBER', 'GAZP', 'LKOH', 'YNDX', 'MTSS']);

export const demoAssetTypeSchema = z.enum(['stock', 'piggy_bank', 'deposit', 'other']);

/** Покупка или продажа акции в демо-портфеле. */
export const childTradeSchema = z.object({
  ticker: demoTickerSchema,
  side: z.enum(['buy', 'sell']),
  quantity: z.coerce
    .number()
    .positive('Количество должно быть больше нуля')
    .max(10_000, 'Слишком много для учебной сделки'),
});

export type ChildTradeInput = z.infer<typeof childTradeSchema>;

/** Цель копилки: «Велосипед — 15 000 ₽» и, по желанию, срок. */
export const piggyBankGoalSchema = z.object({
  goalName: z.string().trim().min(1, 'Название цели обязательно').max(60),
  targetAmount: z.coerce.number().positive('Сумма должна быть больше нуля').max(1_000_000),
  deadline: isoDate.optional(),
});

export type PiggyBankGoalInput = z.infer<typeof piggyBankGoalSchema>;

/** «Отложить в копилку» — сумма перевода из демо-баланса. */
export const piggyDepositSchema = z.object({
  amount: z.coerce.number().positive('Сумма должна быть больше нуля').max(1_000_000),
});

/** Учебный вклад: сумма и срок от ребёнка, ставка — из списка сервера. */
export const childDepositSchema = z.object({
  amount: z.coerce.number().min(100, 'Минимальная сумма — 100 ₽').max(1_000_000),
  termMonths: z.coerce.number().int().min(2, 'Минимум 2 месяца').max(60, 'Максимум 60 месяцев'),
  ratePercent: z.coerce.number().int().min(1).max(30),
});

export type ChildDepositInput = z.infer<typeof childDepositSchema>;

/** Ответы на квиз: ровно один вариант на вопрос, индекс 0..3. */
export const courseAnswerSchema = z.object({
  courseId: z.string().trim().min(1).max(60),
  levelId: z.string().trim().min(1).max(60),
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(60),
        optionIndex: z.coerce.number().int().min(0).max(3),
      }),
    )
    .min(1, 'Нужно ответить хотя бы на один вопрос')
    .max(20),
});

export type CourseAnswerInput = z.infer<typeof courseAnswerSchema>;

/** Профиль ребёнка: правит родитель, ребёнок только читает. */
export const childProfileSchema = z.object({
  displayName: z.string().trim().min(1, 'Имя обязательно').max(60).optional(),
  ageGroup: z.enum(['age_6_9', 'age_10_13', 'age_14_17']).optional(),
  avatarId: z.enum(['mia', 'robot', 'fox', 'star']).optional(),
  consent: z.boolean().optional(),
});

export type ChildProfileInput = z.infer<typeof childProfileSchema>;

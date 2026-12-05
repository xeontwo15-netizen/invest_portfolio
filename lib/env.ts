import { z } from 'zod';

/**
 * Валидация серверного окружения — приложение падает на старте, а не в рантайме
 * на первом запросе. Импортируется ТОЛЬКО из серверного кода.
 *
 * Во время `next build` в Docker у нас ещё нет реальных секретов, поэтому в этой
 * фазе подставляются заглушки; в рантайме они невалидны и валидация строгая.
 */
const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';

const BUILD_PLACEHOLDER = 'build-time-placeholder';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_DATABASE_URL: z.string().min(1).optional(),

  NEXTAUTH_URL: z.string().url().default('http://localhost:3000'),
  NEXTAUTH_SECRET: z.string().min(16, 'NEXTAUTH_SECRET must be at least 16 chars'),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  /**
   * Предыдущий ключ шифрования — только на время ротации. Необязателен;
   * нужен, чтобы читать токены, зашифрованные до смены ключа.
   */
  BROKER_ENCRYPTION_KEY_PREVIOUS: z.string().min(32).optional(),
  /** 32 байта: base64 (44 символа) или 64 hex-символа. */
  BROKER_ENCRYPTION_KEY: z
    .string()
    .min(32, 'BROKER_ENCRYPTION_KEY must encode 32 bytes')
    .default(isBuildPhase ? BUILD_PLACEHOLDER.repeat(3) : ''),

  YC_STORAGE_ENDPOINT: z.string().url().default('https://storage.yandexcloud.net'),
  YC_STORAGE_REGION: z.string().default('ru-central1'),
  YC_STORAGE_BUCKET: z.string().default('invest-reports'),
  YC_STORAGE_ACCESS_KEY_ID: z.string().optional(),
  YC_STORAGE_SECRET_ACCESS_KEY: z.string().optional(),

  YOOKASSA_SHOP_ID: z.string().optional(),
  YOOKASSA_SECRET: z.string().optional(),
  /// Секрет для cron-тикета автопродления (POST /api/payments/recurring).
  PAYMENTS_CRON_SECRET: z.string().min(16).optional(),

  CHILD_MODE_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof schema>;

function parseEnv(): Env {
  const input = {
    ...process.env,
    DATABASE_URL: process.env.DATABASE_URL ?? (isBuildPhase ? 'postgresql://build:build@localhost:5432/build' : undefined),
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET ?? (isBuildPhase ? BUILD_PLACEHOLDER : undefined),
    BROKER_ENCRYPTION_KEY:
      process.env.BROKER_ENCRYPTION_KEY ?? (isBuildPhase ? BUILD_PLACEHOLDER.repeat(3) : undefined),
  };

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment variables:\n${details}\nСмотри .env.example`);
  }
  return parsed.data;
}

export const env = parseEnv();

export const isProduction = env.NODE_ENV === 'production';
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

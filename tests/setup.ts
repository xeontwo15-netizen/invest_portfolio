/**
 * Окружение для юнит-тестов.
 *
 * Модули приложения читают конфигурацию через `lib/env.ts`, который валидирует
 * Zod-схему при импорте. Без переменных любой `import { env }` падал бы ещё до
 * первого теста, поэтому подставляем заведомо валидные тестовые значения.
 *
 * ВАЖНО: здесь только фикстуры, ни одного настоящего секрета. Ключ шифрования —
 * 32 нулевых байта в base64, он годится исключительно для тестов.
 */
// `NODE_ENV` объявлен в @types/node как readonly, поэтому пишем через переменную-ключ:
// `process.env.NODE_ENV = …` и `process.env['NODE_ENV'] = …` ломают `tsc --noEmit`
// (он же гоняется в CI), а присваивание по `string`-ключу тип проходит.
const nodeEnvKey: string = 'NODE_ENV';
process.env[nodeEnvKey] = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.NEXTAUTH_SECRET = 'test-secret-not-for-production-use';
process.env.NEXTAUTH_URL = 'http://localhost:3000';
process.env.BROKER_ENCRYPTION_KEY = 'MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=';
process.env.BROKER_APP_NAME = 'invest-tracker-test';

import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Юнит-тесты без базы данных.
 *
 * Тестируем то, что является «мозгом» и легко ломается незаметно: расчёт
 * метрик, нормализацию брокерских данных, маппинг колонок отчёта, редакцию
 * логов, шифрование и лимиты. Всё, что требует PostgreSQL, живёт в
 * интеграционных тестах (см. docs/ci-cd.md) — в CI на каждый PR их нет,
 * потому что поднимать базу ради проверки типов и логики слишком дорого.
 *
 * `environment: 'node'` — компоненты не тестируются: в проекте нет React
 * Testing Library, а серверная логика и так чистая. Появится UI-логика —
 * добавим `environment: 'jsdom'` отдельным проектом конфига.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: process.env.CI ? { junit: 'reports/junit.xml' } : undefined,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['lib/**/*.ts'],
      exclude: ['lib/**/*.d.ts', 'lib/prisma.ts'],
    },
  },
});

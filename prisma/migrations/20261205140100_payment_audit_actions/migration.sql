-- Новые события журнала для платежей. Postgres 12+ разрешает ADD VALUE в
-- транзакции, но использовать значение можно только после коммита, поэтому
-- миграция отдельная от кода, который пишет эти события.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'payment_started';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'payment_succeeded';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'payment_failed';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'subscription_canceled';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'subscription_resumed';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'subscription_expired';
-- Реестр согласий: кто, на какую редакцию документа и когда согласился.
-- Журнал audit_log уже есть — добавляем в него явные поля согласия, чтобы
-- юрист мог выбрать все согласия запросом, не разбирая metadata.

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM (
  'personal_data',
  'broker_connection',
  'broker_report',
  'parental_child',
  'payment_terms',
  'cookie'
);

-- AlterEnum (значения enum добавляются вне транзакции с их использованием —
-- здесь они только объявляются, поэтому безопасно)
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'consent_recorded';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'consent_withdrawn';

-- AlterTable
ALTER TABLE "audit_log"
  ADD COLUMN "consent_type" "ConsentType",
  ADD COLUMN "document_version" TEXT,
  ADD COLUMN "subject_user_id" TEXT;

-- CreateIndex
CREATE INDEX "audit_log_consent_type_created_at_idx"
  ON "audit_log" ("consent_type", "created_at" DESC);

-- AlterTable
ALTER TABLE "child_profiles" ADD COLUMN "consent_version" TEXT;

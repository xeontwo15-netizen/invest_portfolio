-- Переход детского контура на модель обучения в стиле EdTech.
--
-- ВНИМАНИЕ: таблица child_progress удаляется и заменяется на course_progress
-- (уровни курсов вместо «уроков со звёздами»). На момент этой миграции прод не
-- развёрнут, данных нет; при появлении реальных пользователей миграцию нужно
-- переписать как ALTER + перенос данных (см. docs/data-model.md, раздел «Миграции»).
-- CreateEnum
CREATE TYPE "UserPlan" AS ENUM ('free', 'pro');

-- CreateEnum
CREATE TYPE "AgeGroup" AS ENUM ('age_6_9', 'age_10_13', 'age_14_17');

-- CreateEnum
CREATE TYPE "DemoAssetType" AS ENUM ('stock', 'piggy_bank', 'deposit', 'other');

-- CreateEnum
CREATE TYPE "CourseBadge" AS ENUM ('bronze', 'silver', 'gold');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'child_demo_trade';
ALTER TYPE "AuditAction" ADD VALUE 'child_piggy_deposit';
ALTER TYPE "AuditAction" ADD VALUE 'child_deposit_opened';

-- DropForeignKey
ALTER TABLE "child_progress" DROP CONSTRAINT "child_progress_child_id_fkey";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "plan" "UserPlan" NOT NULL DEFAULT 'free';

-- DropTable
DROP TABLE "child_progress";

-- CreateTable
CREATE TABLE "course_progress" (
    "id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "level_id" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "badge" "CourseBadge",
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_profiles" (
    "id" TEXT NOT NULL,
    "parent_id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "age_group" "AgeGroup" NOT NULL,
    "avatar_id" TEXT NOT NULL DEFAULT 'mia',
    "consent_given_by_parent" BOOLEAN NOT NULL DEFAULT false,
    "consent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "child_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demo_portfolios" (
    "id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 10000,
    "trades_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demo_portfolios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demo_assets" (
    "id" TEXT NOT NULL,
    "portfolio_id" TEXT NOT NULL,
    "type" "DemoAssetType" NOT NULL,
    "name" TEXT NOT NULL,
    "ticker" TEXT,
    "quantity" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "buy_price" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "current_price" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demo_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "piggy_banks" (
    "id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "goal_name" TEXT NOT NULL,
    "target_amount" DECIMAL(14,2) NOT NULL,
    "current_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deadline" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "piggy_banks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposits" (
    "id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "rate_percent" DECIMAL(5,2) NOT NULL,
    "term_months" INTEGER NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deposits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_progress_child_id_updated_at_idx" ON "course_progress"("child_id", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "course_progress_child_id_course_id_level_id_key" ON "course_progress"("child_id", "course_id", "level_id");

-- CreateIndex
CREATE UNIQUE INDEX "child_profiles_child_id_key" ON "child_profiles"("child_id");

-- CreateIndex
CREATE INDEX "child_profiles_parent_id_idx" ON "child_profiles"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "demo_portfolios_child_id_key" ON "demo_portfolios"("child_id");

-- CreateIndex
CREATE INDEX "demo_assets_portfolio_id_type_idx" ON "demo_assets"("portfolio_id", "type");

-- CreateIndex
CREATE INDEX "piggy_banks_child_id_created_at_idx" ON "piggy_banks"("child_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "deposits_child_id_opened_at_idx" ON "deposits"("child_id", "opened_at" DESC);

-- AddForeignKey
ALTER TABLE "course_progress" ADD CONSTRAINT "course_progress_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_profiles" ADD CONSTRAINT "child_profiles_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_profiles" ADD CONSTRAINT "child_profiles_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_portfolios" ADD CONSTRAINT "demo_portfolios_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_assets" ADD CONSTRAINT "demo_assets_portfolio_id_fkey" FOREIGN KEY ("portfolio_id") REFERENCES "demo_portfolios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piggy_banks" ADD CONSTRAINT "piggy_banks_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


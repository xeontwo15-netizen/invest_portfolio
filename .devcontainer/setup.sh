#!/usr/bin/env bash
# Первичная подготовка контейнера: зависимости, схема, демо-данные.
#
# Схему ставим через `prisma db push`, а не `migrate deploy`: миграции в
# prisma/migrations писались вручную и на чистой базе падают (этот долг висит
# в roadmap). Для локального стенда нужна рабочая схема, а не история.
set -euo pipefail

cd /workspaces/invest

echo "→ зависимости"
npm ci --ignore-scripts --no-audit --no-fund

echo "→ схема и клиент Prisma"
npx prisma db push --skip-generate --accept-data-loss
npx prisma generate

echo "→ демо-данные (parent@example.com / child@example.com, пароль Password123!)"
npm run db:seed

echo "✓ готово: запустите npm run dev, порт 3000 откроется сам"

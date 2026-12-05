#!/usr/bin/env bash
# Старт после каждого подъёма контейнера: если база ещё пустая (например,
# volume пересоздали), схема и seed догоняются, а затем поднимается dev-сервер.
set -uo pipefail

cd /workspaces/invest

# Ждём базу: postgres в compose здоров, но первый коннект иногда опаздывает.
for _ in $(seq 1 30); do
  if npx prisma db execute --stdin <<< 'SELECT 1;' >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! npx prisma db execute --stdin <<< 'SELECT 1 FROM users LIMIT 1;' >/dev/null 2>&1; then
  echo "→ база пустая, применяю схему и seed"
  npx prisma db push --skip-generate --accept-data-loss || true
  npm run db:seed || true
fi

if ! curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  echo "→ поднимаю dev-сервер на 3000"
  nohup npm run dev > /tmp/next-dev.log 2>&1 &
fi

echo "✓ приложение: порт 3000 (Ports → Open in Browser)"

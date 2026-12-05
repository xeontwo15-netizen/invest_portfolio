#!/usr/bin/env bash
# Деплой приложения на Compute VM через Docker Compose.
#
# Запускается на самой машине (из CI по SSH или руками):
#   ENV=staging    IMAGE=cr.yandex/<registry>/invest-tracker:sha-abc1234 ./deploy.sh
#   ENV=production IMAGE=... ALLOW_MIGRATE=yes ./deploy.sh
#
# Что делает:
#   1. проверяет обязательные переменные и наличие .env;
#   2. тянет образ, помнит предыдущий (для отката);
#   3. выполняет миграции (staging — всегда, production — только с ALLOW_MIGRATE=yes);
#   4. поднимает/перезапускает контейнеры;
#   5. ждёт healthcheck и делает smoke-тест;
#   6. при провале возвращается на предыдущий образ и возвращает ненулевой код.
#
# Почему скрипт, а не голые команды в CI: откат должен быть одной командой, а не
# ручным разбором того, какой тег был до деплоя.

set -Eeuo pipefail

ENV="${ENV:?ENV не задан (staging|production)}"
IMAGE="${IMAGE:?IMAGE не задан (полный путь к образу в реестре)}"
ALLOW_MIGRATE="${ALLOW_MIGRATE:-no}"
APP_DIR="${APP_DIR:-/srv/invest/${ENV}}"
COMPOSE_FILES=(-f docker-compose.yml -f "docker-compose.${ENV}.yml")
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
WAIT_SECONDS="${WAIT_SECONDS:-90}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"

log() { printf '\033[1;34m[deploy:%s]\033[0m %s\n' "$ENV" "$*"; }
die() { printf '\033[1;31m[deploy:%s] ошибка:\033[0m %s\n' "$ENV" "$*" >&2; exit 1; }

command -v docker >/dev/null || die "docker не установлен"
docker compose version >/dev/null || die "нужен Docker Compose v2"

cd "$APP_DIR" || die "нет каталога $APP_DIR"
[[ -f .env ]] || die "нет $APP_DIR/.env (создайте из infra/env/${ENV}.env.example)"
[[ -f "docker-compose.${ENV}.yml" ]] || die "нет docker-compose.${ENV}.yml"
[[ -f .current-image ]] || touch .current-image

PREVIOUS_IMAGE="$(cat .current-image || true)"

log "образ: $IMAGE"
log "предыдущий: ${PREVIOUS_IMAGE:-нет}"

# 1. Тянем новый образ.
docker pull "$IMAGE"

# 2. Готовим миграции.
run_migrations() {
  log "применяю миграции"
  APP_IMAGE="$IMAGE" docker compose "${COMPOSE_FILES[@]}" run --rm --no-deps migrate
}

if [[ "$ALLOW_MIGRATE" == "yes" ]]; then
  run_migrations
elif [[ "$ENV" == "staging" ]]; then
  run_migrations
else
  log "миграции не запускаю (ALLOW_MIGRATE=$ALLOW_MIGRATE): на production это ручной шаг после подтверждения"
fi

# 3. Поднимаем контейнеры.
export APP_IMAGE="$IMAGE"
docker compose "${COMPOSE_FILES[@]}" up -d --remove-orphans

# 4. Ждём healthcheck приложения.
log "жду готовности приложения (до ${WAIT_SECONDS}s)"
deadline=$((SECONDS + WAIT_SECONDS))
healthy=no
while (( SECONDS < deadline )); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    healthy=yes
    break
  fi
  sleep 3
done

rollback() {
  if [[ -z "$PREVIOUS_IMAGE" ]]; then
    die "откат невозможен: нет предыдущего образа, разбирайтесь руками (docker compose ps)"
  fi
  log "откатываюсь на $PREVIOUS_IMAGE"
  export APP_IMAGE="$PREVIOUS_IMAGE"
  docker compose "${COMPOSE_FILES[@]}" up -d --remove-orphans || true
  sleep 5
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    log "откат успешен, приложение на предыдущей версии"
  else
    die "откат не помог — сервис недоступен, требуется вмешательство"
  fi
}

if [[ "$healthy" != "yes" ]]; then
  docker compose "${COMPOSE_FILES[@]}" ps || true
  docker compose "${COMPOSE_FILES[@]}" logs --tail=80 app || true
  rollback
  exit 1
fi

# 5. Smoke-тест: проверяем не только «жив ли процесс», но и ключевые ответы.
if [[ -x ./smoke-test.sh ]]; then
  if ! ./smoke-test.sh; then
    rollback
    exit 1
  fi
else
  log "smoke-test.sh не найден — пропускаю"
fi

# 6. Фиксируем текущий образ и чистим старые.
printf '%s\n' "$IMAGE" > .current-image
log "деплой завершён: $IMAGE"
docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true
# Оставляем несколько последних тегов, чтобы откат был быстрым.
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep -E "^$(echo "$IMAGE" | cut -d: -f1):" \
  | tail -n +$((KEEP_IMAGES + 1)) \
  | xargs -r docker rmi >/dev/null 2>&1 || true

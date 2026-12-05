#!/usr/bin/env bash
# Материализация секретов из Yandex Cloud Lockbox в .env на машине.
#
# Зачем: Lockbox — единственный источник истины для секретов приложения
# (пароль БД, NEXTAUTH_SECRET, BROKER_ENCRYPTION_KEY, ключи ЮKassa и Object Storage).
# На VM они нужны как переменные окружения Docker Compose, поэтому скрипт
# дёргает версию секрета и рендерит .env по шаблону.
#
# Когда запускать: при первичной настройке машины и после ротации секрета в Lockbox.
# Регулярный деплой НЕ дёргает Lockbox, чтобы оставаться быстрым и не зависеть от сети.
#
#   LOCKBOX_SECRET_ID=e6q... ./sync-secrets.sh production

set -Eeuo pipefail

ENV="${1:?укажите окружение: staging|production}"
APP_DIR="${APP_DIR:-/srv/invest/${ENV}}"
LOCKBOX_SECRET_ID="${LOCKBOX_SECRET_ID:?не задан LOCKBOX_SECRET_ID}"
TEMPLATE="${TEMPLATE:-infra/env/${ENV}.env.example}"

log() { printf '[secrets:%s] %s\n' "$ENV" "$*"; }

command -v yc >/dev/null || { echo "нужен yc CLI" >&2; exit 1; }
command -v jq >/dev/null || { echo "нужен jq" >&2; exit 1; }

log "читаю секрет $LOCKBOX_SECRET_ID из Lockbox"
payload="$(yc lockbox payload get --id "$LOCKBOX_SECRET_ID" --format json)"

# payload.entries: [{key, textValue|binaryValue}]
rendered="$(mktemp)"
trap 'rm -f "$rendered"' EXIT

cp "$TEMPLATE" "$rendered"

# Для каждой пары ключ=значение заменяем строку KEY=... в шаблоне.
# Значения экранируем для sed (символы / & \ в секретах встречаются часто).
while IFS=$'\t' read -r key value; do
  [[ -z "$key" ]] && continue
  escaped="$(printf '%s' "$value" | sed -e 's/[\/&]/\\&/g')"
  if grep -q "^${key}=" "$rendered"; then
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$rendered"
  else
    printf '%s=%s\n' "$key" "$value" >> "$rendered"
  fi
done < <(printf '%s' "$payload" | jq -r '.entries[] | [.key, (.textValue // "")] | @tsv')

install -m 600 -o "$(id -u)" "$rendered" "$APP_DIR/.env"
log "записан $APP_DIR/.env (chmod 600)"

# Проверка: ключевые переменные непустые (иначе приложение упадёт при старте
# с понятной ошибкой, но лучше узнать об этом здесь).
for required in DATABASE_URL NEXTAUTH_SECRET BROKER_ENCRYPTION_KEY; do
  if ! grep -qE "^${required}=.+" "$APP_DIR/.env"; then
    echo "ВНИМАНИЕ: в .env пустой ${required}" >&2
  fi
done
log "готово"

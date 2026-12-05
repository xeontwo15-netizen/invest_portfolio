#!/usr/bin/env bash
# Логический бэкап PostgreSQL в Object Storage.
#
# Штатные бэкапы Yandex Managed PostgreSQL уже есть (ежедневные, хранятся 7 дней,
# PITR включён) — этот скрипт делает дополнительную страховку уровня «данные, а не
# кластер»: обычный pg_dump, который можно поднять на любой машине и проверить
# без восстановления всего кластера.
#
# Установка на VM (cron, ежедневно в 03:10 по Москве):
#   10 3 * * * /srv/invest/scripts/backup-postgres.sh >> /var/log/invest-backup.log 2>&1
#
# Требуется: pg_dump 16+, aws-cli (или yc), доступ к бакету.

set -Eeuo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/invest}"
BUCKET="${YC_STORAGE_BUCKET:?не задан YC_STORAGE_BUCKET}"
ENDPOINT="${YC_STORAGE_ENDPOINT:-https://storage.yandexcloud.net}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${BACKUP_DIR}/invest-${ENV_NAME:-prod}-${STAMP}.sql.gz"

log() { printf '[backup %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

log "дамп в $FILE"
mkdir -p "$BACKUP_DIR"
# --no-owner/--no-privileges: дамп переносим между кластерами с разными ролями.
# --schema: только прикладные схемы, без системных.
pg_dump \
  --dbname="${DIRECT_DATABASE_URL:?не задан DIRECT_DATABASE_URL}" \
  --no-owner \
  --no-privileges \
  --format=plain \
  --compress=9 \
  --file="$FILE"

size="$(du -h "$FILE" | cut -f1)"
log "готово, размер $size"

log "проверяю целостность архива"
gzip -t "$FILE" || { log "архив повреждён — загрузку не делаю"; exit 1; }

AWS_ACCESS_KEY_ID="${YC_STORAGE_ACCESS_KEY_ID:?}" \
AWS_SECRET_ACCESS_KEY="${YC_STORAGE_SECRET_ACCESS_KEY:?}" \
aws --endpoint-url "$ENDPOINT" s3 cp \
  "$FILE" "s3://${BUCKET}/backups/$(basename "$FILE")" \
  --only-show-errors

log "загружено в s3://${BUCKET}/backups/$(basename "$FILE")"

# Удаляем локальные копии старше RETENTION_DAYS и старые объекты в бакете.
find "$BACKUP_DIR" -name 'invest-*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete

cutoff="$(date -u -d "-${RETENTION_DAYS} days" +%Y-%m-%d)"
AWS_ACCESS_KEY_ID="$YC_STORAGE_ACCESS_KEY_ID" \
AWS_SECRET_ACCESS_KEY="$YC_STORAGE_SECRET_ACCESS_KEY" \
aws --endpoint-url "$ENDPOINT" s3 ls "s3://${BUCKET}/backups/" \
  | awk '{print $1, $4}' \
  | while read -r day name; do
      [[ -z "$name" ]] && continue
      if [[ "$day" < "$cutoff" ]]; then
        AWS_ACCESS_KEY_ID="$YC_STORAGE_ACCESS_KEY_ID" \
        AWS_SECRET_ACCESS_KEY="$YC_STORAGE_SECRET_ACCESS_KEY" \
        aws --endpoint-url "$ENDPOINT" s3 rm "s3://${BUCKET}/backups/${name}" --only-show-errors
        log "удалён старый бэкап $name"
      fi
    done

log "готово"

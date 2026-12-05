# Деплой и эксплуатация

Целевая площадка — Yandex Cloud: две независимые пары «Compute VM + Managed PostgreSQL»:
**staging** и **production**. Приложение живёт в Docker-контейнере (standalone-сборка
Next.js), трафик принимает nginx на той же машине, файлы отчётов — в Object Storage.

Как код попадает на машины — в [ci-cd.md](ci-cd.md). Здесь — что должно быть готово
на машинах и как это обслуживать руками.

## Что где лежит

| Компонент | Сервис YC | staging | production |
|---|---|---|---|
| Приложение | Compute VM + Docker Compose | 2 vCPU / 2 ГБ | 4 vCPU / 4 ГБ |
| БД | Managed PostgreSQL 16 | отдельный кластер | отдельный кластер |
| Файлы | Object Storage | `invest-reports-staging` | `invest-reports-prod` |
| Секреты | Lockbox | секрет staging | секрет production |
| DNS | Cloud DNS | `staging.invest.example.ru` | `invest.example.ru` |

Инфраструктурные файлы в репозитории:

```
infra/
├─ env/{staging,production}.env.example   # шаблоны .env (реальные — только на машине/Lockbox)
├─ compose/docker-compose.yml             # общее: app + nginx + одноразовый migrate
├─ compose/docker-compose.staging.yml     # overlay: логи, лимиты, sandbox брокеров
├─ compose/docker-compose.prod.yml        # overlay: warn-логи, ресурсы, рестарт-политика
├─ nginx/nginx.conf                       # общий конфиг, зоны лимитов
├─ nginx/proxy_params_invest              # заголовки проксирования
├─ nginx/conf.d/staging.conf              # домен, Basic Auth, мягкие лимиты
├─ nginx/conf.d/production.conf           # домен, TLS, HSTS, лимиты
└─ scripts/{deploy,smoke-test,backup-postgres,sync-secrets}.sh
```

## Первичная настройка машины

### 1. Готовим VM

```bash
# Ubuntu 22.04/24.04, публичный IP, security group: 22 (только ваш офис), 80, 443
sudo apt update && sudo apt install -y docker.io docker-compose-v2 rsync curl jq postgresql-client-16 awscli
sudo usermod -aG docker invest
# каталог деплоя и владелец
sudo mkdir -p /srv/invest/{staging,prod} && sudo chown -R invest:invest /srv/invest
```

### 2. Клонируем infra-файлы

CI привозит их сам при каждом деплое, но для первого раза нужны локально:

```bash
scp infra/compose/*.yml invest@vm:/srv/invest/prod/
scp -r infra/nginx invest@vm:/srv/invest/prod/
scp infra/scripts/deploy.sh infra/scripts/smoke-test.sh invest@vm:/srv/invest/prod/
ssh invest@vm 'chmod +x /srv/invest/prod/*.sh'
```

### 3. Секреты из Lockbox

```bash
# на машине, с yc CLI и правами на чтение секрета
LOCKBOX_SECRET_ID=<id секрета prod> ENV=production ./infra/scripts/sync-secrets.sh production
# результат: /srv/invest/prod/.env с правами 600
```

Что должно быть в секрете: `DATABASE_URL` (pooler 6432), `DIRECT_DATABASE_URL` (primary 5432),
`NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `BROKER_ENCRYPTION_KEY`, `YOOKASSA_*`, `YC_STORAGE_*`.
Полный список — [infra/env/production.env.example](../infra/env/production.env.example).

### 4. Сертификат

```bash
sudo certbot certonly --webroot -w /var/www/certbot -d invest.example.ru --email ops@example.ru --agree-tos
sudo systemctl enable --now certbot.timer     # автопродление
```

nginx в Compose монтирует `/etc/letsencrypt` и `/var/www/certbot` только для чтения.

### 5. Первый запуск

```bash
cd /srv/invest/prod
ENV=production IMAGE=cr.yandex/<registry>/invest-tracker:v0.1.0 ALLOW_MIGRATE=yes ./deploy.sh
```

`deploy.sh` применит миграции, поднимет контейнеры, дождётся `/api/health` и выполнит
smoke-тест; при провале вернётся к предыдущему образу (`/srv/invest/prod/.current-image`).

## Как устроен запуск

Два Compose-файла накладываются друг на друга:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env up -d
```

- `app` — standalone Next.js, порт `127.0.0.1:3000` (наружу не смотрит), healthcheck через
  `/api/health`, `no-new-privileges`, ограниченный `tmpfs`, ротация логов 5×10 МБ;
- `migrate` — профиль `tools`, запускается только явно (`docker compose run --rm migrate`),
  чтобы миграции не выполнялись при каждом рестарте;
- `nginx` — TLS 1.2+, HSTS, ограничение размера тела запроса, зоны `limit_req` для
  `/api/brokers/`, `/api/import/`, формы входа.

Различия окружений — только в overlay-файлах: staging получает `LOG_LEVEL=debug`,
`BROKER_SANDBOX=true`, Basic Auth и `X-Robots-Tag: noindex`; production — `LOG_LEVEL=warn`,
`BROKER_SANDBOX=false`, лимиты ресурсов и рестарт-политику.

## Обновление и откат

**Обычный путь** — тег `vX.Y.Z` в `main`, прод-деплой ждёт подтверждения (см. [ci-cd.md](ci-cd.md)).

**Руками на машине** (аварийный случай):

```bash
cd /srv/invest/prod
ENV=production IMAGE=cr.yandex/<registry>/invest-tracker:<новый тег> ALLOW_MIGRATE=no ./deploy.sh
# откат:
ENV=production IMAGE=$(cat .previous-image) ALLOW_MIGRATE=no ./deploy.sh
```

Порядок всегда: **образ тянется → миграции (если разрешены) → контейнеры → smoke**.
Миграции необратимы автоматически: откатывать их можно только вручную и с бэкапом,
поэтому они пишутся обратносовместимыми.

## Бэкапы и восстановление

- **Managed PostgreSQL**: автоматические ежедневные бэкапы (7 дней) + PITR. Включаются
  в консоли YC при создании кластера; раз в месяц — учебное восстановление в отдельный
  кластер, иначе «бэкапы есть» остаётся верой.
- **Логические дампы** дополнительно, раз в сутки по cron:

  ```bash
  10 3 * * * /srv/invest/prod/backup-postgres.sh >> /var/log/invest-backup.log 2>&1
  ```

  Скрипт делает `pg_dump`, проверяет `gzip -t`, кладёт в `s3://<bucket>/backups/` и
  удаляет копии старше `RETENTION_DAYS` (по умолчанию 14).
- **Object Storage**: versioning на бакете отчётов.
- **Секреты**: эталон в Lockbox, на машине — производная копия; копия в менеджере паролей команды.
- **RPO/RTO**: RPO 24 ч (ежедневный дамп; при PITR — минуты), RTO 1–2 ч
  (новый кластер + восстановление дампа + переключение `.env`).

## Мониторинг

| Что | Как |
|---|---|
| Живость приложения | `/api/health` (проверяет и БД) + healthcheck Docker + внешний probe YC Monitoring |
| Ошибки приложения | `docker compose logs app` → YC Logging; ошибки 5xx в access-логе nginx |
| Медленные запросы | `pg_stat_statements` в Managed PG; в первую очередь `getPortfolioSnapshot` |
| Диск и образы | `df -h`, `docker image prune` (deploy.sh чистит сам, оставляя 3 последних тега) |
| Лимиты | 429 в access-логе: всплеск означает либо атаку, либо слишком активный клиент |

## Локальная проверка production-сборки

```bash
npm ci
npm run build
npm start        # http://localhost:3000
```

Локальная сборка со `output: 'standalone'` на Windows/SMB-диске может падать на
`EPERM: symlink` при копировании `.next/standalone` — это ограничение ФС, не кода;
в Linux-контейнере (Docker) проблемы нет, а CI собирает образ именно в Linux.

## Связанные документы

- [ci-cd.md](ci-cd.md) — ветвление, GitHub Actions, секреты, политика миграций, откат.
- [prod-checklist.md](prod-checklist.md) — что проверить перед выкатом на прод.
- [security.md](security.md) — шифрование токенов, лимиты, аудит, реакция на инцидент.

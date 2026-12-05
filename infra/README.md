# infra — два окружения на Yandex Cloud

Каталог отвечает за машины, на которых работает приложение. Здесь нет кода
приложения и нет секретов — только файлы, которые приезжают на VM.

## Что внутри

| Путь | Назначение |
|---|---|
| `env/staging.env.example`, `env/production.env.example` | шаблоны `.env`: все переменные с комментариями «зачем». Реальные значения — в Lockbox |
| `compose/docker-compose.yml` | app + nginx + одноразовый `migrate` (профиль `tools`) |
| `compose/docker-compose.staging.yml` | overlay staging: debug-логи, sandbox брокеров, Basic Auth, noindex |
| `compose/docker-compose.prod.yml` | overlay production: warn-логи, лимиты ресурсов, рестарт-политика |
| `nginx/nginx.conf` | один общий конфиг: gzip, зоны `limit_req`, формат лога без query string |
| `nginx/proxy_params_invest` | заголовки проксирования (`X-Forwarded-*`, таймауты) |
| `nginx/conf.d/staging.conf` | staging vhost: TLS, Basic Auth, мягкие лимиты |
| `nginx/conf.d/production.conf` | production vhost: TLS, HSTS, статика с immutable-кешем, лимиты |
| `scripts/deploy.sh` | деплой с проверкой здоровья и автоматическим откатом |
| `scripts/smoke-test.sh` | проверка после деплоя: health, редиректы, 401, заголовки |
| `scripts/backup-postgres.sh` | ежедневный `pg_dump` в Object Storage с ротацией |
| `scripts/sync-secrets.sh` | материализация секретов из Lockbox в `.env` |

## Быстрый старт на новой машине

```bash
# 1. каталог
sudo mkdir -p /srv/invest/{staging,prod} && sudo chown -R invest:invest /srv/invest

# 2. файлы инфраструктуры (обычно их привозит CI, для первого раза — вручную)
scp infra/compose/*.yml               invest@vm:/srv/invest/prod/
scp -r infra/nginx                    invest@vm:/srv/invest/prod/
scp infra/scripts/*.sh                invest@vm:/srv/invest/prod/
ssh invest@vm 'chmod +x /srv/invest/prod/*.sh'

# 3. секреты из Lockbox -> .env (chmod 600)
scp infra/env/production.env.example invest@vm:/srv/invest/prod/template.env
ssh invest@vm 'cd /srv/invest/prod && LOCKBOX_SECRET_ID=<id> TEMPLATE=template.env ENV=production ./sync-secrets.sh production'

# 4. сертификат
sudo certbot certonly --webroot -w /var/www/certbot -d invest.example.ru --agree-tos -m ops@example.ru

# 5. первый деплой
cd /srv/invest/prod && ENV=production IMAGE=cr.yandex/<registry>/invest-tracker:v0.1.0 ALLOW_MIGRATE=yes ./deploy.sh
```

## Правила, которые легко нарушить

1. **Порты.** Приложение публикует только `127.0.0.1:3000`. Если однажды понадобится
   открыть его наружу — значит, сломался nginx, а не «нужно для отладки».
2. **Миграции на проде** запускаются только с `ALLOW_MIGRATE=yes`, который приходит
   из ручного подтверждения в CI. Никаких `up -d` «на всякий случай» — контейнер
   `migrate` живёт в профиле `tools` и сам не стартует.
3. **Секреты.** `.env` создаётся `sync-secrets.sh` и не редактируется руками: при
   следующем деплое изменения в Lockbox перезапишут файл.
4. **Откат.** `deploy.sh` пишет текущий образ в `.current-image`; предыдущий
   достаточно передать в `IMAGE`, чтобы вернуться.
5. **Логи.** Формат access-лога не содержит query string: токены в URL не должны
   попадать в файлы. Меняя `log_format`, помните об этом.

Подробности эксплуатации — [docs/deployment.md](../docs/deployment.md),
процесс CI/CD — [docs/ci-cd.md](../docs/ci-cd.md), проверки перед продом —
[docs/prod-checklist.md](../docs/prod-checklist.md).

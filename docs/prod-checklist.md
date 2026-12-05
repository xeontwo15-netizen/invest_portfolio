# Чек-лист «готов к production»

Проходить целиком перед каждым мажорным релизом и при первом выкате окружения.
Пункт считается закрытым, только если указанный в колонке «проверка» результат
реально получен — «выглядит нормально» не считается.

## 1. Секреты и конфигурация

| # | Пункт | Проверка |
|---|---|---|
| 1.1 | `NEXTAUTH_SECRET` сгенерирован (`openssl rand -base64 32`), уникален для прода | `grep NEXTAUTH_SECRET /srv/invest/prod/.env` — не пустой, не равен staging |
| 1.2 | `BROKER_ENCRYPTION_KEY` — 32 байта, свой у прода, хранится в Lockbox | `node -e "console.log(Buffer.from(process.env.BROKER_ENCRYPTION_KEY,'base64').length)"` → `32` |
| 1.3 | `BROKER_ENCRYPTION_KEY_PREVIOUS` пуст (не идёт ротация) | `grep -c '^BROKER_ENCRYPTION_KEY_PREVIOUS=$' …` → `1` |
| 1.4 | `NEXTAUTH_URL` = внешний HTTPS-адрес, без хвостового слэша | `grep NEXTAUTH_URL` |
| 1.5 | Прод-ключи ЮKassa (не тестовые) | в кабинете ЮKassa магазин в статусе «боевой» |
| 1.6 | Секреты лежат в Lockbox, а не только на VM | `yc lockbox payload get --id … --format json \| jq '.entries \| length'` |
| 1.7 | `.env` на сервере с правами `600`, владелец — пользователь деплоя | `ls -l /srv/invest/prod/.env` |
| 1.8 | В git нет `.env`, ключей и паролей | `git log -p -- .env` пусто; `git grep -nE '(BEGIN [A-Z ]*PRIVATE KEY\|sk_live\|CHANGE_ME_)' -- ':!*.example'` пусто |
| 1.9 | `SEED_PASSWORD` не задан на проде | `grep '^SEED_PASSWORD=$' …` → найдено |

## 2. База данных и бэкапы

| # | Пункт | Проверка |
|---|---|---|
| 2.1 | Отдельный кластер/БД прода, не staging | `SELECT current_database()` на прод-хосте |
| 2.2 | `DATABASE_URL` через pooler (6432), `DIRECT_DATABASE_URL` — primary (5432) | `grep -E '^(DATABASE_URL\|DIRECT_DATABASE_URL)'` — порты 6432/5432 |
| 2.3 | `sslmode=require` в обеих строках | та же проверка |
| 2.4 | Миграции применены, дрейфа нет | `npx prisma migrate status` → `Database schema is up to date!` |
| 2.5 | Автоматические бэкапы кластера включены, срок хранения ≥ 7 дней | консоль YC → Managed PostgreSQL → Резервные копии |
| 2.6 | Bзят и проверен ручной бэкап в Object Storage | `infra/scripts/backup-postgres.sh` → в бакете есть `backups/invest-prod-*.sql.gz` |
| 2.7 | Восстановление из бэкапа проверено хотя бы раз | `pg_restore`/`psql` в отдельный кластер, `SELECT count(*) FROM assets` > 0 |
| 2.8 | RPO/RTO зафиксированы и достижимы | RPO 24 ч, RTO 1–2 ч (см. [deployment.md](deployment.md)) |
| 2.9 | Пользователь приложения не суперпользователь БД | `SELECT rolsuper FROM pg_roles WHERE rolname = current_user` → `false` |

## 3. TLS, домен, прокси

| # | Пункт | Проверка |
|---|---|---|
| 3.1 | Сертификат валиден, выдан на прод-домен | `curl -vI https://invest.example.ru 2>&1 \| grep -E 'subject\|expire'` |
| 3.2 | Автопродление Certbot настроено | `systemctl list-timers \| grep certbot` |
| 3.3 | HTTP редиректит на HTTPS | `curl -sI http://invest.example.ru \| grep -i location` → `https://…` |
| 3.4 | HSTS отдаётся | `curl -sI https://invest.example.ru \| grep -i strict-transport` |
| 3.5 | `server_tokens off` (версия nginx не светится) | `curl -sI https://invest.example.ru \| grep -i '^server:'` → `nginx` без версии |
| 3.6 | TLS 1.0/1.1 отключены | `openssl s_client -connect invest.example.ru:443 -tls1_1` → ошибка |
| 3.7 | `client_max_body_size` ≥ 12 МБ (отчёты до 10 МБ) | `grep client_max_body_size infra/nginx/nginx.conf` |

## 4. Безопасность приложения

| # | Пункт | Проверка |
|---|---|---|
| 4.1 | Rate limiting работает | 61 запрос к `/api/brokers` без сессии → `429` с `Retry-After` |
| 4.2 | Защищённые страницы редиректят на `/login` | `curl -sI https://…/dashboard` → `307`, `Location: /login?callbackUrl=…` |
| 4.3 | API без сессии отвечает `401` JSON, а не HTML-редиректом | `curl -s -o /dev/null -w '%{http_code}' https://…/api/brokers` → `401` |
| 4.4 | Токены брокеров не видны клиенту | ответ `GET /api/brokers` не содержит `encryptedToken`/`token` |
| 4.5 | В логах нет токенов и полных номеров счетов | `docker compose logs app \| grep -E '(Bearer \|token=\|"account":"[0-9]{8})'` пусто |
| 4.6 | Согласие требуется: `POST /api/brokers` без `consent:true` → `422` | ручной запрос с сессией |
| 4.7 | `audit_log` пишется при подключении брокера | `SELECT action, broker, created_at FROM audit_log ORDER BY created_at DESC LIMIT 5` |
| 4.8 | Заголовки безопасности на всех ответах | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` |
| 4.9 | Детский режим: ребёнок не читает портфель родителя | вход детским аккаунтом → `/api/portfolios` → `[]`/`403` |

## 5. Отладка и логи

| # | Пункт | Проверка |
|---|---|---|
| 5.1 | `NODE_ENV=production` | `docker compose exec app printenv NODE_ENV` |
| 5.2 | `LOG_LEVEL=warn` (не `debug`) | `.env` прода |
| 5.3 | `BROKER_SANDBOX=false` | `.env` прода |
| 5.4 | Prisma не логирует SQL с параметрами | `lib/prisma.ts`: `log` зависит от `NODE_ENV`, в проде только `error` |
| 5.5 | Логи ограничены по объёму (ротация) | `docker compose config \| grep -A3 logging` |
| 5.6 | Логи nginx не содержат query string (токены в URL исключены) | `grep log_format infra/nginx/nginx.conf` — только `$uri` |

## 6. Деплой и наблюдаемость

| # | Пункт | Проверка |
|---|---|---|
| 6.1 | `/api/health` отвечает `{"status":"ok","db":"up"}` | `curl -fsS https://…/api/health` |
| 6.2 | Smoke-тест проходит | `BASE_URL=https://… ./infra/scripts/smoke-test.sh` |
| 6.3 | Деплой проверен на staging той же сборкой | тег образа на staging совпадает с прод-тегом |
| 6.4 | Откат проверен (хотя бы на staging) | `deploy.sh` с предыдущим тегом |
| 6.5 | Внешний мониторинг `/api/health` настроен (YC Monitoring / uptime-сервис) | алерт приходит при остановленном контейнере |
| 6.6 | Алерт по ошибкам 5xx в nginx-логе | правило в YC Monitoring Logs |
| 6.7 | Свободное место на диске под образы ≥ 30 % | `df -h /` |
| 6.8 | Перезагрузка VM переживается без рук | `docker compose restart` и `reboot` → приложение поднимается само (`restart: unless-stopped`) |

## 7. Продуктовые ограничения (не забыть)

| # | Пункт |
|---|---|
| 7.1 | Форма входа (`/login`) работает end-to-end, а не заглушка |
| 7.2 | `/demo` закрыт на проде (`NODE_ENV=production` в `app/demo/page.tsx` отдаёт 404) |
| 7.3 | Дисклеймер «не брокер, не инвестиционная рекомендация» виден на главной |
| 7.4 | Демо-пользователи seed в базе отсутствуют |
| 7.5 | Non-goals соблюдены: нет торговли из приложения, нет соцсети, нет налогового учёта вне РФ, токены брокеров не хранятся на клиенте |

## Открытые пункты (сознательно не закрыты)

- **Несколько инстансов приложения**: rate limit и кеш «данные на вчера» живут в памяти
  процесса. При масштабировании нужен Redis (`docs/security.md`, `lib/security/rate-limit.ts`).
- **Форма входа** — заглушка; до её реализации пункт 7.1 не закрыть, прод-пользователей нет.
- **Бэкап `audit_log`** отдельно не настраивался: он попадает в общий дамп БД,
  отдельный экспорт — в roadmap.
- **Проверка восстановления staging-кластера** — раз в месяц вручную, регламента автоматизации нет.

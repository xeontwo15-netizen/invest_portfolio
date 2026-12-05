# Деплой и эксплуатация

Целевая площадка — Yandex Cloud: Compute VM с Docker, Managed PostgreSQL, Object Storage.

## Компоненты

| Компонент | Сервис YC | Зачем |
|---|---|---|
| Приложение | Compute VM (Ubuntu 22.04/24.04) + Docker | один контейнер Next.js, `restart: unless-stopped` |
| БД | Managed Service for PostgreSQL 15 | бэкапы, pooler (6432), primary (5432) |
| Файлы | Object Storage, бакет `invest-reports` | отчёты брокеров, presigned URL |
| Секреты | Lockbox / переменные окружения VM | без секретов в образе и в git |
| Прокси/HTTPS | nginx + Certbot на той же VM (или ALB) | TLS, заголовки, rate limit |

## Первый деплой

### 1. База

```bash
# в консоли YC: создать кластер PostgreSQL, БД invest, пользователя invest_app
# включить доступ из подсети VM (security group)
```

Две строки подключения:

- `DATABASE_URL` — через pooler, порт **6432**, `sslmode=require`, `connection_limit=10`;
- `DIRECT_DATABASE_URL` — primary, порт **5432**, только для миграций.

### 2. Секреты

```bash
openssl rand -base64 32   # NEXTAUTH_SECRET
openssl rand -base64 32   # BROKER_ENCRYPTION_KEY (32 байта!)
```

`BROKER_ENCRYPTION_KEY` нельзя менять «на горячую»: старые токены станут нечитаемыми.
Ротация = расшифровать старым ключом → зашифровать новым (скрипт появится с брокер-адаптерами).

Полный список — [../.env.example](../.env.example). Минимум для старта:
`DATABASE_URL`, `DIRECT_DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `BROKER_ENCRYPTION_KEY`,
`YC_STORAGE_*` (если нужен импорт).

### 3. Миграции (отдельный job)

В образе рантайма нет Prisma CLI, поэтому миграции — отдельный шаг. Вариант A — на VM:

```bash
docker run --rm --env-file /etc/invest/.env invest-tracker:latest \
  sh -c "npx prisma migrate deploy"   # требует dev-зависимости → см. вариант B
```

Вариант B (рекомендуется) — с машины разработчика/CI, где есть репозиторий:

```bash
DIRECT_DATABASE_URL='postgresql://…:5432/invest?sslmode=require' npx prisma migrate deploy
```

Вариант C — отдельный «migrator»-образ (тот же Dockerfile до стадии builder):
`docker build --target builder -t invest-migrator . && docker run --rm --env-file .env invest-migrator npx prisma migrate deploy`.

Порядок выката: **миграции → новый образ**. Миграции пишем обратносовместимыми
(сначала добавить колонку, потом использовать; удалять — через релиз).

### 4. Сборка и запуск

```bash
git clone https://github.com/xeontwo15-netizen/invest_portfolio.git /opt/invest
cd /opt/invest
docker build -t invest-tracker:$(date +%Y%m%d-%H%M) .
docker run -d --name invest \
  --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  --env-file /etc/invest/.env \
  invest-tracker:latest
```

- порт публикуется только на loopback: наружу — через nginx/ALB с TLS;
- `HEALTHCHECK` бьёт в `/api/health` (там же проверка БД): `docker ps` покажет `healthy`;
- логи: `docker logs -f invest` (stdout/stderr, ничего не пишем в файлы внутри контейнера).

### 5. nginx (минимально)

```nginx
server {
  listen 443 ssl http2;
  server_name invest.example.com;

  client_max_body_size 20m;   # отчёты брокеров

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

`NEXTAUTH_URL` должен совпадать с внешним HTTPS-адресом, иначе callback-редиректы
и cookie будут ломаться.

## Обновление

```bash
cd /opt/invest && git pull
npx prisma migrate deploy                  # до смены контейнера, с DIRECT_DATABASE_URL
docker build -t invest-tracker:new .
docker rm -f invest && docker run -d --name invest … invest-tracker:new
```

Откат: запустить предыдущий тег (`invest-tracker:<старый>`). Миграции откатываем вручную —
поэтому они обязаны быть совместимы с предыдущей версией кода.

## Бэкапы и восстановление

- Managed PostgreSQL: включить автоматические бэкапы (7–30 дней), раз в месяц —
  проверка восстановления в отдельный кластер;
- Object Storage: versioning на бакете отчётов;
- `.env` хранить в Lockbox/секретах, а не только на VM; копия — в менеджере паролей команды;
- RPO = 24 ч (ежедневный бэкап), RTO = 1–2 ч (новый кластер + `pg_restore`).

## Мониторинг

| Что | Как |
|---|---|
| Живость | `/api/health` + YC Monitoring probe / `HEALTHCHECK` |
| Ошибки API | `console.error('[api] unhandled error')` в логах контейнера → сбор через `docker logs`/YC Logging |
| Медленные запросы | pg_stat_statements в Managed PG; отдельно смотреть `getPortfolioSnapshot` |
| Диск VM | docker images копятся — `docker image prune -f` по cron |

## Чеклист перед продом

- [ ] `NEXTAUTH_SECRET` и `BROKER_ENCRYPTION_KEY` — сгенерированы, лежат в секретах
- [ ] `NEXTAUTH_URL` = внешний HTTPS-адрес
- [ ] `DIRECT_DATABASE_URL` указывает на primary (5432), `DATABASE_URL` — на pooler (6432)
- [ ] миграции применены (`npx prisma migrate status`)
- [ ] бакет Object Storage создан, у сервисного аккаунта только нужные права (`storage.editor` на бакет)
- [ ] `/api/health` отвечает `200 {"status":"ok","db":"up"}`
- [ ] демо-пользователи seed **не** залиты в прод (или удалены)
- [ ] TLS-сертификат и автопродление настроены
- [ ] бэкапы БД включены и проверено восстановление

## Локальная проверка production-сборки

```bash
npm ci
npm run build
npm start        # http://localhost:3000
```

Локальная сборка со `output: 'standalone'` на Windows/SMB-диске может падать на
`EPERM: symlink` при копировании `.next/standalone` — это ограничение ФС, не кода;
в Linux-контейнере (Docker) проблемы нет.

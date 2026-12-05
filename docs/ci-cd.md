# CI/CD и Git-процесс

Репозиторий обслуживает два окружения на Yandex Cloud — **staging** и **production** —
и одно правило: в `main` попадает только то, что прошло проверки и было выкачено на
staging. Всё остальное — детали реализации этого правила.

## Структура репозитория

Приложение Next.js лежит в корне (так работает `next build` и Dockerfile), инфраструктура —
в `infra/`, автоматизация — в `.github/`.

```
.
├─ app/ components/ lib/ prisma/ …   # приложение
├─ tests/                            # юнит-тесты (vitest)
├─ infra/                            # всё, что касается машин и окружений
│  ├─ env/                           # шаблоны .env для staging и production
│  ├─ compose/                       # docker-compose.yml + overlay на окружение
│  ├─ nginx/                         # конфиг прокси и виртуальные хосты
│  └─ scripts/                       # deploy, smoke-test, backup, sync-secrets
└─ .github/
   ├─ workflows/ci.yml               # проверки (PR + переиспользование в деплое)
   ├─ workflows/deploy.yml           # сборка образа и выкатка на оба окружения
   └─ actions/deploy/action.yml      # общая SSH-обвязка деплоя
```

## Ветвление

```
main       ●────────────●────────────●         прод, только merge и теги
          ╱            ╱            ╱
develop  ●──●──●──●──●──●──●──●──●             staging, авто-деплой на каждый push
        ╱    ╲   ╲
feature/*     ●   ●                            работа, PR в develop
```

| Ветка | Что означает | Что происходит автоматически |
|---|---|---|
| `main` | production | ничего до тега; пуш защищён branch protection |
| `develop` | staging | CI + сборка образа + деплой на staging + миграции |
| `feature/*`, `fix/*` | работа | CI на PR |

Правила:

1. **Прямых пушей в `main` и `develop` нет.** Ветки защищены: обязательный PR,
   обязательные проверки `Lint`, `Typecheck`, `Unit tests`, `Prisma schema`, `Build`,
   запрет force-push, для `main` — ещё и обязательный review.
2. **PR маленький и про одно.** PR, который меняет схему БД, миграции и UI сразу,
   невозможно откатить по частям.
3. **Миграция — часть PR.** Если менять `schema.prisma`, миграция создаётся в том же
   PR (`npx prisma migrate dev --name …`). CI падает, если схема и `prisma/migrations`
   разошлись.
4. **Релиз = тег.** Прод-деплой запускается тегом `vX.Y.Z` на коммите из `main`,
   а не «последним состоянием ветки».
5. **Фича-флаги вместо долгих веток.** Если функциональность не готова к прод-трафику,
   она закрывается переменной окружения, а не живёт месяцами в ветке.

## Конвейер

```mermaid
flowchart LR
    pr[Pull request] --> ci{CI: lint · typecheck · test · prisma · build}
    ci -->|зелёный| review[Review и merge в develop]
    review --> img[Сборка образа<br/>cr.yandex/…/invest-tracker:sha-…]
    img --> stg[Деплой staging<br/>миграции автоматически]
    stg --> smoke[Smoke-тест]
    smoke --> tag[Тег vX.Y.Z на main]
    tag --> appr{Ручное подтверждение<br/>environment: production}
    appr --> migr[Миграции — только с confirm_migrate=yes]
    migr --> prod[Деплой production]
    prod --> smoke2[Smoke-тест и HSTS/SSL]
```

### Что делает `ci.yml`

| Job | Команда | Зачем именно так |
|---|---|---|
| `lint` | `npm run lint` | ESLint ловит забытые зависимости в `useEffect` и неиспользуемые импорты |
| `typecheck` | `npm run typecheck` | `tsc --noEmit` — единственная защита от рассинхрона типов Prisma и кода |
| `test` | `npm run test -- --coverage` | vitest на фикстурах, без БД: быстро и без секретов |
| `prisma` | `prisma validate` + `migrate diff --exit-code` | проверяет, что схема соответствует миграциям |
| `build` | `npm run build`, затем `test -f .next/standalone/server.js` | ловит ошибки, которые видны только на сборке (Server/Client boundary) |

Важно: **сборка идёт без секретов**. `lib/env.ts` на фазе `phase-production-build`
подставляет заглушки, поэтому CI не нужны доступы к БД, Lockbox или ЮKassa. Если
однажды понадобится секрет на этапе сборки — это сигнал, что данные протекают в
сборку, и так делать не надо.

CI использует `npm ci --ignore-scripts` и отдельный `npx prisma generate`: если
postinstall сломается, ошибка будет на своём шаге, а не внутри установки.

### Что делает `deploy.yml`

| Job | Триггер | Миграции | Подтверждение |
|---|---|---|---|
| `verify` | всегда | — | — |
| `image` | после `verify` | — | — |
| `deploy-staging` | push в `develop` или `workflow_dispatch` с `environment=staging` | **авто** | нет |
| `deploy-prod` | тег `v*.*.*` или `workflow_dispatch` с `environment=production` | только при `confirm_migrate=yes` | environment `production` (Required reviewers) |

Образ собирается **один раз** и выкатывается в оба окружения: это исключает
классическую проблему «на staging работало, на проде другой билд».

Деплой идёт по SSH: составное действие `.github/actions/deploy` синхронизирует
`infra/` на машину и запускает `infra/scripts/deploy.sh`, который умеет откатываться
на предыдущий образ, если health-check или smoke-тест не прошли.

## Секреты

Две независимые системы, и это осознанно:

**GitHub Secrets** — только доступ к инфраструктуре, ничего из данных приложения:

| Секрет | Где используется |
|---|---|
| `YC_REGISTRY_ID` | адрес реестра образов |
| `YC_SA_KEY_JSON` | ключ сервисного аккаунта для `docker login` в `cr.yandex` |
| `SSH_PRIVATE_KEY` | один ключ деплоя для обеих машин |
| `STAGING_HOST`, `STAGING_USER`, `STAGING_KNOWN_HOSTS` | staging |
| `PROD_HOST`, `PROD_USER`, `PROD_KNOWN_HOSTS` | production |
| `PROD_BASIC_AUTH` | заголовок для smoke-теста staging (Basic Auth) |

**Yandex Cloud Lockbox** — секреты приложения (`DATABASE_URL`, `NEXTAUTH_SECRET`,
`BROKER_ENCRYPTION_KEY`, ключи ЮKassa и Object Storage). На машине они
материализуются в `/srv/invest/<env>/.env` скриптом `infra/scripts/sync-secrets.sh`
и никогда не проходят через CI и не попадают в логи GitHub Actions.

Правила:

- `.env` в git не бывает: в репозитории только `infra/env/*.env.example` с заглушками
  `CHANGE_ME`, и `.gitignore` это стережёт;
- в логах приложения нет токенов и полных номеров счетов — за это отвечает
  `lib/security/redact.ts` (см. [security.md](security.md));
- ключ `BROKER_ENCRYPTION_KEY` уникален для каждого окружения: staging-токены не
  должны расшифровываться прод-ключом;
- ротация: `Lockbox → новая версия → sync-secrets.sh → перезапуск`. Для ключа
  шифрования сначала выставляется `BROKER_ENCRYPTION_KEY_PREVIOUS`, потом
  перешифровываются подключения, потом `_PREVIOUS` убирается.

## Prisma Migrate: разные правила для окружений

| Окружение | Как применяются | Почему |
|---|---|---|
| локально | `npx prisma migrate dev` | создаёт миграцию и накатывает её на dev-базу |
| staging | `prisma migrate deploy` в `deploy.sh` перед сменой образа | ломать staging не страшно, а расхождение схемы — страшно |
| production | `prisma migrate deploy` в `deploy.sh` **только** при `ALLOW_MIGRATE=yes`, который приходит из ручного `confirm_migrate=yes` | деструктивная миграция на проде необратима |

Дополнительно:

- миграции пишутся обратносовместимыми: сначала добавить колонку и заполнить,
  использовать в следующем релизе, удалять — ещё через релиз. Иначе откат образа
  оставит код на схеме, которой он не ждёт;
- `DIRECT_DATABASE_URL` (порт 5432, primary) используется миграциями,
  `DATABASE_URL` (pooler 6432) — приложением;
- перед прод-релизом с миграцией: `npx prisma migrate status` против прод-базы
  показывает, что уже применено, а что нет.

## Релиз

```bash
git switch main && git pull
git tag -a v1.4.0 -m "Релиз 1.4.0: календарь выплат"
git push origin v1.4.0
```

1. GitHub запускает `deploy.yml`, `verify` и `image` проходят автоматически.
2. Job `deploy-prod` ждёт подтверждения в **Actions → Deploy → Review deployments**.
3. Если в релизе есть миграции — перед подтверждением запустите workflow вручную:
   `Run workflow` → `environment=production`, `image_tag=v1.4.0`, `confirm_migrate=yes`.
4. После выкатки `deploy.sh` сам проверяет `/api/health` и вызывает `smoke-test.sh`.

## Откат

| Что | Как | Время |
|---|---|---|
| Код | повторный деплой предыдущего тега: `workflow_dispatch`, `image_tag=v1.3.2` | ~2 мин |
| Автоматически | `deploy.sh` сам возвращает предыдущий образ, если health/smoke не прошли | ~1 мин |
| Миграция | только вручную, обратной миграцией и с бэкапом; поэтому миграции обратносовместимы | часы |

Откат кода **не откатывает схему**: если новая версия добавила колонку и пишет в неё,
старый образ продолжит работать (колонка лишняя, но nullable). Если новая версия
удалила колонку — откат кода сломается, поэтому удаление выносится в отдельный релиз.

## Локальные команды

```bash
npm run lint            # ESLint
npm run typecheck       # tsc --noEmit
npm test                # vitest, 40 тестов
npm run test:coverage   # с покрытием lib/**
npm run build           # сборка standalone
```

Проверить, что миграции не разошлись со схемой (нужна любая PostgreSQL):

```bash
npx prisma migrate diff \
  --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma \
  --shadow-database-url "postgresql://user:pass@localhost:5432/shadow" \
  --exit-code
```

## Что дальше по процессу

Открытые пункты (см. [roadmap.md](roadmap.md)):

- интеграционные тесты на реальной PostgreSQL в CI (сейчас юнит-тесты без БД);
- `prisma migrate status` как отдельный шаг перед прод-деплоем (а не вручную);
- автоматическая проверка, что образ запускается и отвечает `/api/health`
  в CI до пуша в реестр (сейчас это ловит staging);
- Dependabot/Renovate для обновления зависимостей: `xlsx` ставится из
  `cdn.sheetjs.com`, это нужно контролировать отдельно.

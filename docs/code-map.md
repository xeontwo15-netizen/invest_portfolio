# Карта кода

Что лежит где и за что отвечает. Правило: если файл непонятен без чтения — допишите
комментарий-контракт в его начале (см. «Договорённости» в [../README.md](../README.md)).

## Корень

| Файл | Ответственность |
|---|---|
| `package.json` | скрипты: `dev`, `build` (= `prisma generate && next build`), `start`, `lint`, `typecheck`, `prisma:migrate`, `db:seed`; `postinstall` генерирует Prisma Client |
| `next.config.mjs` | `output: 'standalone'` (образ), `serverComponentsExternalPackages` для `@prisma/client` и `prisma`, ESLint не блокирует сборку |
| `tsconfig.json` | strict, `paths: {"@/*": ["./*"]}`, `moduleResolution: bundler` |
| `middleware.ts` | edge-защита `/dashboard`, `/child`, `/admin`: JWT, роль, редиректы, security-заголовки; matcher — см. [access-control.md](access-control.md) |
| `Dockerfile` | три стадии: deps (`npm ci` + `prisma generate`) → builder (`npm run build`) → runner (standalone, non-root `nextjs`, healthcheck) |
| `.env.example` | все переменные окружения с комментариями |
| `README.md` | продукт, стек, три правила данных, запуск, индекс документации |

## `app/` — маршруты и страницы

| Файл | Ответственность |
|---|---|
| `app/layout.tsx` | корневой layout, метаданные, `globals.css` |
| `app/page.tsx` | `/` → редирект по роли из JWT (`child` → `/child`, остальные → `/dashboard`) |
| `app/globals.css` | CSS-переменные (тёмная тема), базовые стили |
| `app/(auth)/layout.tsx` | центрированный контейнер для экранов входа |
| `app/(auth)/login/page.tsx` | заглушка формы входа; контракт: `signIn('credentials', { email, password, callbackUrl })` |
| `app/(dashboard)/layout.tsx` | `requirePageUser()`, редирект `child` → `/child`, навигация дашборда |
| `app/(dashboard)/dashboard/page.tsx` | сводка: вызывает `getPortfolioSnapshot`, показывает счётчики (UI — TODO) |
| `app/(dashboard)/dashboard/portfolios/page.tsx` | список портфелей (TODO: форма создания) |
| `app/(dashboard)/dashboard/assets/page.tsx` | список активов с фильтрами (TODO) |
| `app/(dashboard)/dashboard/cashflows/page.tsx` | календарь выплат (TODO) |
| `app/(child)/layout.tsx` | `assertChildAccess(user, null)` → 403-редирект в `/dashboard?error=no_child_linked` |
| `app/(child)/child/page.tsx` | учебный обзор (TODO) |
| `app/(child)/child/goals/page.tsx` | цели ребёнка (TODO) |

## `app/api/` — REST

Все обработчики обёрнуты в `route()`; подробные контракты — [api.md](api.md).

| Файл | Методы |
|---|---|
| `app/api/auth/[...nextauth]/route.ts` | `GET`, `POST` — NextAuth handler (прокидывает `authOptions`) |
| `app/api/health/route.ts` | `GET` — `SELECT 1`, 200/503 |
| `app/api/portfolios/route.ts` | `GET` список (+ `_count.assets`), `POST` создание с транзакционным сбросом `isDefault` |
| `app/api/assets/route.ts` | `GET` фильтры `portfolioId/status/type/q` + пагинация, `POST` создание (без цены) |
| `app/api/assets/[id]/route.ts` | `GET` актив+метрики, `PATCH` закрытие позиции (DELETE отсутствует намеренно) |
| `app/api/assets/[id]/valuations/route.ts` | `GET` история, `POST` upsert по `(assetId,date,source)` |
| `app/api/cashflows/route.ts` | `GET` фильтры `assetId/status/from/to`, `POST` создание |
| `app/api/brokers/route.ts` | `GET` подключения (без токенов) + каталог брокеров, `POST` подключение/пере-авторизация |
| `app/api/brokers/[broker]/test-connection/route.ts` | `POST` живая проверка токена (недоступность API — не 5xx) |
| `app/api/brokers/[broker]/portfolio/route.ts` | `GET` портфель через адаптер + кеш «данные на вчера» |
| `app/api/brokers/[broker]/operations/route.ts` | `GET` операции за окно `from`/`to` (по умолчанию 90 дней) |
| `app/api/brokers/reports/preview/route.ts` | `POST` multipart-разбор отчёта (≤10 МБ) с предпросмотром и правкой маппинга; `GET` подсказка о ролях колонок |

## `lib/` — домен и инфраструктура

| Файл | Ответственность | Ключевые экспорты |
|---|---|---|
| `lib/prisma.ts` | singleton Prisma Client (переживает HMR dev-сервера) | `prisma` |
| `lib/env.ts` | zod-валидация окружения; на `phase-production-build` подставляет заглушки, иначе бросает при отсутствии | `env`, `isBuildPhase` |
| `lib/auth.ts` | `authOptions` для NextAuth: Prisma-адаптер, JWT-стратегия, credentials (bcrypt), Google по наличию переменных, колбэки `jwt`/`session` (кладут `role`, `parentId`) | `authOptions` |
| `lib/rbac.ts` | ролевые проверки и `AuthError`: `requireUser`, `requireRole`, `hasRole`, `assertChildAccess`, `requirePageUser` | см. слева |
| `lib/access.ts` | принадлежность объектов пользователю (IDOR): `assertPortfolioAccess`, `assertAssetAccess`, `assertCashflowAccess`, `resolveDefaultPortfolioId` | см. слева |
| `lib/api.ts` | конверт ответа `{data}` / `{error}`, `route()`-обёртка с маппингом `AuthError`/`ZodError`/`P2002`/`P2025`/`P2003`, пагинация | `jsonOk`, `jsonError`, `route`, `parsePagination` |
| `lib/validation.ts` | все zod-схемы входа и enum-схемы (источник правды для API) | `createAssetSchema`, `createValuationSchema`, `createCashflowSchema`, `createPortfolioSchema`, `closeAssetSchema` |
| `lib/portfolio-metrics.ts` | вся аналитика: последняя оценка, первая оценка (себестоимость), суммы дохода, `totalReturnPct`, `closeAsset` | `getPortfolioSnapshot`, `getAssetMetrics`, `closeAsset` |
| `lib/encryption.ts` | AES-256-GCM для токенов брокеров, формат `v1.<iv>.<tag>.<ct>`, ключ 32 байта base64/hex | `encryptSecret`, `decryptSecret` |
| `lib/storage.ts` | клиент Yandex Object Storage (S3 API), ключи объектов, presigned upload/download | `createUploadUrl`, `createDownloadUrl`, `reportObjectKey` |
| `lib/constants.ts` | роли и допустимые роли контуров | `AppRole`, `DASHBOARD_ROLES`, `CHILD_MODE_ROLES` |
| `lib/brokers/types.ts` | контракт интеграций: `BrokerAdapter`, `BrokerResult`, `BrokerAsset`, `BrokerCashflow`, коды ошибок | см. слева |
| `lib/brokers/errors.ts` | `BrokerError`, RU-сообщения, `toBrokerResult`, `brokerErrorStatus` | см. слева |
| `lib/brokers/http.ts` | единая политика сети: таймауты, retry 3 с экспоненциальной задержкой, `Retry-After` | `fetchJson`, `fetchWithRetry` |
| `lib/brokers/normalize.ts` | нормализация чисел/дат/валют/типов из ответов и отчётов | `toDecimalString`, `toIsoDate`, `toAssetType` |
| `lib/brokers/cache.ts` | `BrokerSnapshot`: чтение/запись, `withSnapshotCache` (fallback «данные на вчера») | см. слева |
| `lib/brokers/connections.ts` | владение подключением, расшифровка токенов, регистрация, статусы | `loadConnection`, `registerConnection`, `credentialsFromConnection` |
| `lib/brokers/route-helpers.ts` | обвязка роутов: роль, контекст адаптера, `unwrapping` результата | `adapterContext`, `brokerResponse` |
| `lib/brokers/adapters/{alor,tinkoff,finam,bcs}.ts` | API-адаптеры брокеров (особенности — [brokers.md](brokers.md)) | `create*Adapter` |
| `lib/brokers/parsers/*` | разбор CSV/Excel/HTML: формат, кодировка, схемы колонок, построчные ошибки | `parseReport`, `detectSchema` |

## `prisma/`

| Файл | Ответственность |
|---|---|
| `prisma/schema.prisma` | модели и инварианты (см. [data-model.md](data-model.md)); `directUrl` для миграций |
| `prisma/seed.ts` | идемпотентные демо-данные: parent+child, портфель, SBER/ОФЗ/вклад, оценки, дивиденды |
| `prisma/migrations/README.md` | как создавать и применять миграции |

## `types/`

| Файл | Ответственность |
|---|---|
| `types/next-auth.d.ts` | augmentation `Session.user` и `JWT`: `id`, `role`, `parentId` |

## `components/`, `public/`

| Путь | Ответственность |
|---|---|
| `components/ui/` | примитивы интерфейса (кнопки, карточки, таблицы, поля). Пока только README с контрактом |
| `components/themes/` | токены оформления и `ThemeProvider` (тёмная/светлая), пока README |
| `public/` | статика (иконки, шрифты) |

## Что читать в каком порядке

1. `README.md` — продукт и правила.
2. `prisma/schema.prisma` — форма данных.
3. `lib/portfolio-metrics.ts` — как из данных получается «сколько у меня и сколько приносит».
4. `app/api/assets/[id]/valuations/route.ts` — эталон тонкого роута.
5. `app/(child)/layout.tsx` + `assertChildAccess` — как работает изоляция детского контура.

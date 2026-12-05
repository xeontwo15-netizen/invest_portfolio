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
| `app/layout.tsx` | корневой layout: метаданные, `globals.css` + `tokens.css`, обёртка `<ThemeProvider>`, `suppressHydrationWarning` на `<html>` |
| `app/page.tsx` | `/` → редирект по роли из JWT (`child` → `/child`, остальные → `/dashboard`) |
| `app/globals.css` | базовые стили документа (фон из `--bg-app`, типографика, фокус, табулярные цифры); значения — только из токенов |
| `app/(auth)/layout.tsx` | центрированный контейнер для экранов входа |
| `app/(auth)/login/page.tsx` | заглушка формы входа; контракт: `signIn('credentials', { email, password, callbackUrl })` |
| `app/(dashboard)/layout.tsx` + `.module.css` | `requirePageUser()`, редирект `child` → `/child`, липкая шапка (бренд, навигация, пользователь, `ThemeSwitcher`) |
| `app/(dashboard)/dashboard/page.tsx` + `loading.tsx`/`error.tsx` | портфель: `loadDashboardScreen` → состояния ready/empty/stale/no-portfolio; скелетоны, баннер «данные на вчера» |
| `app/(dashboard)/dashboard/portfolios/page.tsx` | список портфелей (TODO: форма создания) |
| `app/(dashboard)/dashboard/assets/page.tsx` | список активов с фильтрами (TODO) |
| `app/(dashboard)/dashboard/cashflows/page.tsx` | простой список выплат (полный календарь — на `/dashboard/calendar`) |
| `app/(dashboard)/dashboard/calendar/page.tsx` + `.module.css` | календарь дивидендов: `?year=&month=`, `loadCalendar`, месяц/список на клиенте |
| `app/(dashboard)/dashboard/import/page.tsx` + `.module.css` | импорт отчёта: `ImportWizard` + подсказки по форматам брокеров |
| `app/(dashboard)/dashboard/brokers/page.tsx` + `.module.css` | подключения: сервер читает безопасные поля, клиент `BrokerConnections` |
| `app/(dashboard)/dashboard/settings/page.tsx` + `.module.css` | настройки: темы, детский аккаунт, тариф |
| `app/(dashboard)/dashboard/design/page.tsx` + `.module.css` | витрина дизайн-системы: компоненты, состояния, три темы, пять поз Мии |
| `app/demo/page.tsx` + `.module.css` | предпросмотр всех семи экранов на фиксированных данных, без БД и без входа |
| `app/asset/[id]/page.tsx` + `loading.tsx`/`error.tsx`/`not-found.tsx` | карточка актива: график оценок, выплаты, доходность, комиссии; `assertAssetAccess` → `notFound()` |
| `app/(child)/layout.tsx` + `.module.css` | `assertChildAccess(user, null)` → 403-редирект в `/dashboard?error=no_child_linked`; принудительная тема `game` на поддереве, прогресс «Путь инвестора», гид Мия в углу |
| `app/(child)/child/page.tsx` + `.module.css` | детский режим: копилка, вклад, демо-портфель, квиз, маскот |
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
| `app/api/brokers/reports/import/route.ts` | `POST` запись разобранного отчёта в портфель: идемпотентно, без дублей, `revalidateTag('dashboard')` |
| `app/api/child-accounts/route.ts` | `GET` дети родителя с прогрессом обучения, `POST` создание детского аккаунта (bcrypt) + аудит, `DELETE` отвязка `parentId`, а не удаление |
| `app/api/child/portfolio/route.ts` | `GET` демо-портфель: баланс, позиции, лимит сделок по тарифу |
| `app/api/child/portfolio/trade/route.ts` | `POST` демо-сделка по котировке MOEX (виртуальные деньги) |
| `app/api/child/piggy-bank/route.ts` | `GET` копилка и цели, `POST` цель или пополнение копилки |
| `app/api/child/deposit/route.ts` | `GET` вклады, `POST` открыть учебный вклад (сложный процент) |
| `app/api/child/course/route.ts` | `GET` контент курсов и уровня без ответов, `POST` ответы квиза (проверка на сервере) |
| `app/api/child/profile/route.ts` | `GET` профиль ребёнка, `PATCH` только родитель/admin |
| `app/api/payments/checkout/route.ts` | `POST` создание платежа ЮKassa, `GET` последние платежи |
| `app/api/payments/subscription/route.ts` | `GET` состояние тарифа, `POST` отмена/возобновление продления |
| `app/api/payments/webhook/route.ts` | `POST` вебхук ЮKassa: статус перечитывается по API, применение идемпотентно |
| `app/api/payments/recurring/route.ts` | `POST` тик автопродления по секрету `x-cron-secret` |
| `app/api/consents/route.ts` | `GET` журнал согласий пользователя + версии документов, `POST` фиксация согласия (`consent_recorded`) |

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
| `lib/encryption.ts` | AES-256-GCM для токенов брокеров, формат `v1.<iv>.<tag>.<ct>`, ключ 32 байта base64/hex, ротация через `BROKER_ENCRYPTION_KEY_PREVIOUS` | `encryptSecret`, `decryptSecret`, `maskSecret` |
| `lib/security/redact.ts` | редакция секретов в логах: маскировка токенов/счетов/email, обрезка глубины и длины | `redactValue`, `redactText`, `safeError`, `maskAccountNumber` |
| `lib/security/rate-limit.ts` | in-memory скользящее окно: правила `brokers`/`imports` 10/мин, edge-совместимо (без Node/Prisma) | `consumeRateLimit`, `peekRateLimit`, `resetRateLimits`, `RATE_LIMIT_RULES` |
| `lib/security/audit.ts` | журнал `audit_log`: `writeAuditLog` никогда не бросает, IP/user-agent из заголовков | `writeAuditLog`, `auditRequest`, `clientIp` |
| `lib/security/guards.ts` | `enforceRateLimit` (ключ = userId, аудит `rate_limit_exceeded`, `ApiError 429` с `Retry-After`) | `enforceRateLimit`, `rateLimitScopeForPath` |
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
| `lib/brokers/catalog.ts` | клиент-безопасный каталог брокеров (без адаптеров и Node-зависимостей) | `BROKERS`, `brokerMeta`, `API_BROKERS`, `PARSER_BROKERS` |
| `lib/format.ts` | форматирование чисел, денег, процентов, дат и склонений для всего UI | `formatMoney`, `formatPercent`, `formatDate`, `plural` |
| `lib/labels.ts` | русские подписи enum-значений (тип, статус, повторяемость, единица) | `ASSET_TYPE_LABEL`, `CASHFLOW_STATUS_LABEL`, `labelOf` |
| `lib/screens/freshness.ts` | последний удачный снимок агрегата в памяти процесса — источник «данных на вчера» | `rememberSnapshot`, `recallSnapshot` |
| `lib/screens/dashboard.ts` | данные главного экрана: активы, итоги, доход за 12 мес., ближайшая выплата, кеш `unstable_cache` 60 c/тег `dashboard` | `loadDashboardScreen`, `readDashboard` |
| `lib/screens/asset.ts` | данные карточки актива: метрики, точки графика, выплаты, комиссии, доходность | `loadAssetDetail` |
| `lib/screens/calendar.ts` | календарь: выплаты месяца, итоги, годовая полоса, ближайшие 6 | `loadCalendar` |
| `lib/screens/child.ts` | витринные данные детского раздела для `/demo` (только предпросмотр, в проде не используется) | `loadChildScreen` |
| `lib/moex.ts` | котировки MOEX ISS: запрос, кеш 5 мин, учебные заглушки при недоступности биржи | `getQuotes`, `getQuote`, `parseIssResponse`, `DEMO_TICKERS` |
| `lib/child/profile.ts` | профиль ребёнка, возрастные группы, согласие родителя, тариф семьи | `getChildProfile`, `ensureChildProfile`, `updateChildProfile`, `planForChild` |
| `lib/child/portfolio.ts` | демо-портфель: баланс, сделки, средняя цена, лимит сделок на `free` | `getDemoPortfolio`, `executeDemoTrade`, `ensureDemoPortfolio` |
| `lib/child/savings.ts` | копилка (цель, прогресс) и учебные вклады (сложный процент) | `getPiggyBank`, `setPiggyGoal`, `addToPiggyBank`, `calculateDeposit`, `openDeposit` |
| `lib/child/courses.ts` | контент курсов: карточки, вопросы, объяснения; правила тарифа и возраста | `COURSES`, `findCourse`, `findLevel`, `coursesForPlan`, `visibleForAge` |
| `lib/child/progress.ts` | бейджи, баллы, разблокировка уровней, суммарный прогресс, реплики маскота | `badgeFor`, `pointsFor`, `isLevelUnlocked`, `summarize`, `mascotFeedback` |
| `lib/child/grading.ts` | проверка ответов на сервере и upsert прогресса с сохранением лучшего результата | `submitLevel`, `CourseError` |
| `lib/child/learning.ts` | сборка экрана курсов для SSR: доступные курсы, уровни, прогресс, контент уровня | `loadLearningView`, `levelContent` |
| `lib/plans.ts` | правила тарифов без БД: лимиты, цены, период/grace, состояния подписки, тексты отказов | `PLAN_LIMITS`, `PLAN_PRICES`, `resolvePlanState`, `periodEnd`, `limitMessage` |
| `lib/legal/documents.ts` | тексты и версии документов `/legal/*`; `CONSENT_DOCUMENTS` связывает тип согласия с редакцией |
| `lib/consents.ts` | `recordConsent` / `recordConsentWithdrawal`: журнал согласий (тип, версия, subject, IP) |
| `lib/subscriptions.ts` | слой БД для подписки: состояние тарифа, включение оплаченного периода, past_due/expired, отмена и возобновление, тариф ребёнка | `getPlanState`, `activatePaidPeriod`, `markPastDue`, `expireSubscription`, `planForChildAccount` |
| `lib/limits.ts` | проверки лимитов до записи в БД: `enforceLimit` бросает `LimitExceededError` 403 `LIMIT_EXCEEDED` с `details` | `enforceLimit`, `assertPortfolioLimit`, `assertAssetLimit`, `assertBrokerLimit`, `limitsOverview` |
| `lib/payments/yookassa.ts` | HTTP-клиент ЮKassa: Basic-auth, `Idempotence-Key`, таймаут 15 c, создание/чтение/отмена платежа, recurring по `payment_method_id` | `createPayment`, `getPayment`, `cancelPayment`, `yookassaConfigured` |
| `lib/payments/service.ts` | сценарии: checkout, применение статуса провайдера, тик автопродления и grace; источник правды — API ЮKassa, не тело вебхука | `startCheckout`, `syncPaymentFromProvider`, `applyProviderPayment`, `runBillingTick` |
| `lib/payments/errors.ts` | `PaymentError` и маппинг в HTTP-статус (402 карта отклонена, 502/504 провайдер) | `PaymentError`, `paymentErrorStatus` || `lib/screens/demo-data.ts` | фиксированные данные для `/demo`: портфель, график, выплаты, календарь, брокеры, дети, тарифы, квиз | `DEMO_*` |

### `components/screens/` — экраны детского режима

| Файл | Ответственность |
| --- | --- |
| `components/screens/CoursesGrid.tsx` | сетка курсов и уровней: прогресс, бейджи, закрытые уровни |
| `components/screens/CourseQuiz.tsx` | квиз: `answering` → `submitting` → `result` / `error`; ответы проверяет сервер |
| `components/screens/ChildPlayground.tsx` | демо-портфель, копилка, учебный вклад (после мутации `router.refresh()`) |
| `components/screens/PlanPicker.tsx` | блок «Тариф»: состояние, период оплаты, checkout/отмена/возобновление, история платежей |

## `prisma/`

| Файл | Ответственность |
|---|---|
| `prisma/migrations/20261205120000_init/` | базовая миграция доменной схемы (`migrate diff --from-empty`) |
| `prisma/migrations/20261205120100_security_audit_and_child_progress/` | `audit_log`, `child_progress`, enum `AuditAction` |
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
| `components/themes/tokens.css` | примитивы (палитра, отступы 2…80 px, радиусы, типографика, тени, движение) и семантика трёх тем `[data-theme='dark'|'light'|'game']`; `dark` продублирован на `:root` для первого кадра |
| `components/themes/ThemeProvider.tsx` | `next-themes`: `attribute="data-theme"`, ключ `invest-tracker-theme`, `enableSystem={false}`; экспортирует `THEMES`, `ThemeName`, `isThemeName` |
| `components/themes/ThemeSwitcher.tsx` | сегментированный радиогрупп тем (стрелки ←/→), рендерит выбор после монтирования |
| `components/ui/Card.tsx` | `Card` (variant, padding, interactive, as) + `CardHeader`/`CardBody`/`CardFooter` |
| `components/ui/Button.tsx` | варианты primary/secondary/ghost/danger, размеры, `loading`, иконки, `block` |
| `components/ui/Badge.tsx` | статус: tone (6), soft/solid, размеры, `dot`, `icon` |
| `components/ui/ProgressBar.tsx` | прогресс 0…max, `indeterminate` без `value`, тона, `striped`, ARIA `progressbar` |
| `components/ui/Table.tsx` | набор табличных компонентов, плотность, сортировка через `aria-sort`, `TableEmpty`, `TableLoadingRows` |
| `components/ui/Skeleton.tsx` | плейсхолдеры загрузки (rect/text/title/circle) с повторением геометрии |
| `components/ui/EmptyState.tsx` | пустое состояние: заголовок, описание, маскот, действие |
| `components/ui/ErrorState.tsx` | ошибка: человеческое описание, машинный `code`, `details`, `retry`, `role="alert"` |
| `components/ui/Mascot.tsx` | Мия: `MascotPose` (hello/explain/success/error/waiting), `MASCOT_POSES`, `POSES_ALT`, `next/image` |
| `app/(dashboard)/dashboard/design/` | живая витрина дизайн-системы: все компоненты и три темы |
| `components/screens/PortfolioTable.tsx` | таблица портфеля: стоимость, доходность, выплаты; колонки скрываются на ≤1023/≤639 px |
| `components/screens/StatCard.tsx` | крупная метрика с подсказкой и тоном (стоимость, доход, следующая выплата) |
| `components/screens/ValuationChart.tsx` | график оценок на серверном SVG (без клиентского JS), подписи min/max и дельта |
| `components/screens/CalendarView.tsx` | календарь выплат: месяц/список, годовая полоса, «скоро» (клиент) |
| `components/screens/ImportWizard.tsx` | drag-and-drop, предпросмотр, правка маппинга, построчные ошибки, импорт (клиент) |
| `components/screens/BrokerConnections.tsx` | карточки брокеров: токен для API, ссылка на импорт для парсеров (клиент) |
| `components/screens/Quiz.tsx` | квиз детского режима с мгновенной проверкой и объяснением (клиент) |
| `components/screens/SettingsPanel.tsx` | темы, управление детским аккаунтом, тариф (клиент) |
| `components/screens/RefreshButton.tsx` | «Обновить» через `router.refresh()` |
| `public/mascot/` | пять SVG-поз Мии (канон и требования — [mascot.md](mascot.md)) |

## Инфраструктура, тесты и CI

| Файл | Ответственность |
|---|---|
| `.github/workflows/ci.yml` | проверки на PR: lint → typecheck → тесты (JUnit + coverage) → схема Prisma (`validate` + `migrate diff`) → сборка; вызывается как `workflow_call` из деплоя |
| `.github/workflows/deploy.yml` | сборка образа с двумя тегами, затем `verify` → `deploy-staging` (develop) → `deploy-prod` (тег `v*` или ручной запуск с approval) |
| `.github/actions/deploy/action.yml` | составное действие: SSH-ключ, known_hosts, rsync `infra/` на VM, запуск `deploy.sh` с окружением и параметром миграций |
| `infra/compose/docker-compose.yml` | база: `app` (loopback-порт, healthcheck, лимиты), профиль `tools` с `migrate`, `nginx` с TLS |
| `infra/compose/docker-compose.staging.yml` | overlay staging: debug-логи, `BROKER_SANDBOX=true`, htpasswd, лимиты контейнера |
| `infra/compose/docker-compose.prod.yml` | overlay production: warn-логи, боевые брокеры, лимиты памяти и PID, restart-политика |
| `infra/nginx/nginx.conf` | глобальные настройки: `log_format` без query string, `server_tokens off`, зоны `limit_req` для API брокеров/импорта/логина |
| `infra/nginx/conf.d/production.conf` | HTTPS, HSTS, ACME, кеш статики, запрет dot-файлов, лимиты на API |
| `infra/nginx/conf.d/staging.conf` | staging-домен за Basic Auth, `X-Robots-Tag: noindex`, мягкие лимиты |
| `infra/nginx/proxy_params_invest` | общие proxy-заголовки (`X-Real-IP`, `X-Forwarded-*`) — от них зависит `clientIp()` в аудите |
| `infra/scripts/deploy.sh` | pull → миграции (условно) → `up -d` → ожидание `/api/health` → smoke → `.current-image` → prune; откат при провале |
| `infra/scripts/smoke-test.sh` | проверки после выката: health, `/login`, редирект `/dashboard`, 401 на API, security-заголовки |
| `infra/scripts/backup-postgres.sh` | `pg_dump` → gzip → Object Storage, проверка архива, ретенция локальных копий |
| `infra/scripts/sync-secrets.sh` | Lockbox → `infra/env/<env>.env` на VM (`chmod 600`), предупреждения о пустых обязательных ключах |
| `infra/env/*.env.example` | шаблоны окружений: только имена переменных и заглушки `CHANGE_ME_`, значения — из Lockbox |
| `scripts/validate-infra.mjs` | офлайн-проверка YAML (workflows, action, compose) — работает в CI без Docker и облака |
| `vitest.config.ts` | конфиг юнит-тестов: alias `@`, node-окружение, JUnit-репорт в CI, coverage по `lib/**` |
| `tests/setup.ts` | подставляет валидные фиктивные env до импорта `lib/env.ts` — тесты не требуют базы и секретов |
| `tests/normalize.test.ts` | деньги и даты брокеров: разбор «1 234,56», скобки как минус, Excel-серии, округление `toFixed` |
| `tests/rate-limit.test.ts` | окно лимита: сброс по времени, независимость ключей, `Retry-After`, `peek` |
| `tests/redact.test.ts` | редакция логов: токены и счета не попадают в вывод, `safeError` без метаданных Prisma |
| `tests/encryption.test.ts` | AES-256-GCM: round-trip, разный шифротекст при том же входе, подмена байт ловится, ротация ключа |

## Что читать в каком порядке

1. `README.md` — продукт и правила.
2. `prisma/schema.prisma` — форма данных.
3. `lib/portfolio-metrics.ts` — как из данных получается «сколько у меня и сколько приносит».
4. `app/api/assets/[id]/valuations/route.ts` — эталон тонкого роута.
5. `app/(child)/layout.tsx` + `assertChildAccess` — как работает изоляция детского контура.
6. `components/themes/tokens.css` — из чего собирается любой экран (см. [ui-kit.md](ui-kit.md)).
7. `lib/screens/dashboard.ts` + `app/(dashboard)/dashboard/page.tsx` — эталон «сервер собирает данные, клиент только интерактив» (см. [screens.md](screens.md)).
8. `.github/workflows/deploy.yml` + `infra/scripts/deploy.sh` — как код доезжает до VM и что происходит при провале (см. [ci-cd.md](ci-cd.md)).

### UI-кит и доменные компоненты (второй этап)

| Файл | Ответственность |
|---|---|
| `app/(dev)/ui-kit/page.tsx` | витрина: серверная обёртка, метаданные, `robots: noindex` |
| `app/(dev)/ui-kit/UiKitGallery.tsx` | клиентская витрина: секции компонентов и блок «три темы рядом» |
| `components/ui/Input.tsx` | поле ввода: лейбл, подсказка, ошибка, иконка, суффикс |
| `components/ui/Select.tsx` | нативный `<select>` (`Select`) и кастомный listbox (`SelectList`) |
| `components/ui/Tabs.tsx` | вкладки портфелей: roving tabindex, стрелки, `TabPanel` |
| `components/ui/Dialog.tsx` | модальное окно на нативном `<dialog>` + `showModal()` |
| `components/ui/Sheet.tsx` | боковая панель (мобильное меню) на `<dialog>` |
| `components/ui/Toast.tsx` | `ToastProvider` + `useToast`, автоскрытие, пауза на hover |
| `components/ui/Tooltip.tsx` | подсказка на hover/focus, `aria-describedby` |
| `components/dashboard/PortfolioSummary.tsx` | стоимость, изменение за день, доход в год, ближайшая выплата |
| `components/dashboard/AssetRow.tsx` | строка актива и её заголовок, колонки по container query |
| `components/dashboard/AssetChart.tsx` | график оценок на SVG, цвета из токенов |
| `components/dashboard/CashflowList.tsx` | история выплат: получено / план / отменено |
| `components/brokers/BrokerCard.tsx` | карточка брокера: API-токен или отчёт-парсер |
| `components/child/MascotGuide.tsx` | маскот + реплика (пузырь), три размера |
| `public/mascot/placeholder.png` | заглушка маскота для `MascotGuide` по умолчанию |
### Навигация и оболочка (третий этап)

| Файл | Ответственность |
|---|---|
| `lib/nav.ts` | `ADULT_NAV`, `ADULT_FOOTER_NAV`, `CHILD_NAV`, `isActiveHref()`, `breadcrumbsFor()` — единственный список адресов и подписей |
| `components/layout/Sidebar.tsx` | постоянный сайдбар ≥1024 px: бренд, разделы, детский режим, тема, профиль |
| `components/layout/Header.tsx` | шапка: крошки, название портфеля, индикатор синхронизации, «Обновить» (`router.refresh`) |
| `components/layout/MobileNav.tsx` | hamburger → `Sheet` с теми же ссылками, темой и профилем |
| `components/layout/Breadcrumbs.tsx` | крошки по `usePathname`, хвост для `/asset/[id]` через `trail` |
| `components/layout/ChildNav.tsx` | детская навигация «таблетками» (min-height 44 px, `aria-current`) |
| `components/layout/NavIcons.tsx` | девять инлайн-иконок 20×20 без внешнего пакета |
| `app/(dashboard)/layout.tsx` | оболочка взрослого контура: сайдбар + шапка + `<main>` |
| `app/(auth)/layout.tsx` | центрированная карточка входа без навигации |
| `app/(dashboard)/dashboard/not-found.tsx` | 404 внутри рабочей области (оболочка остаётся) |
| `app/(dashboard)/dashboard/brokers/{loading,error,not-found}.tsx` | состояния раздела брокеров |

Правило: адрес попадает в `lib/nav.ts` только вместе с `page.tsx`. Динамических
`href` в конфиге нет — `/asset/[id]` не в навигации, он открывается из таблицы.
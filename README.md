# Инвест-трекер — портфель и дивиденды

**Invest Portfolio** — веб-приложение для учёта личного капитала: собирает в одном месте
все активы (акции, облигации, ETF, крипту, вклады, недвижимость, металлы, выданные займы,
НПФ, структурные продукты), показывает текущую стоимость портфеля, полученный и
запланированный доход, и ведёт календарь выплат — дивидендов, купонов, аренды, процентов.

Репозиторий: [xeontwo15-netizen/invest_portfolio](https://github.com/xeontwo15-netizen/invest_portfolio) (private).

> **Это не брокер.** Приложение не выставляет сделки, не хранит деньги, не даёт
> инвестиционных рекомендаций и не является налоговой отчётностью. Это учёт и аналитика
> поверх данных, которые пользователь вносит сам или импортирует из отчётов брокеров.

---

## Что делает сайт

| Возможность | Состояние | Где смотреть |
|---|---|---|
| Портфели пользователя (несколько на аккаунт, разные валюты) | каркас + API | `app/api/portfolios`, [docs/data-model.md](docs/data-model.md) |
| Активы 11 типов с гибкими единицами (шт., граммы, м², контракты) | каркас + API | `app/api/assets`, `prisma/schema.prisma` |
| История оценок (Valuation) → текущая стоимость | каркас + API | [docs/data-model.md](docs/data-model.md) |
| Доходность на лету: полученный доход, план, нереализованный P&L | реализовано | [lib/portfolio-metrics.ts](lib/portfolio-metrics.ts) |
| Календарь денежных потоков (дивиденды, купоны, аренда, проценты) | каркас + API | `app/api/cashflows` |
| Закрытие позиции с сохранением истории | реализовано | `closeAsset` в [lib/portfolio-metrics.ts](lib/portfolio-metrics.ts) |
| Роли: parent / child / admin, детский режим без реальных денег | реализовано | [docs/access-control.md](docs/access-control.md) |
| Подключение брокеров: ALOR, Т-Инвестиции, Финам, БКС (API-адаптеры) | реализовано | [docs/brokers.md](docs/brokers.md) |
| Разбор отчётов Сбера, ВТБ, Альфы (CSV/Excel/HTML) с предпросмотром и правкой маппинга | реализовано | [lib/brokers/parsers](lib/brokers/parsers), [docs/brokers.md](docs/brokers.md) |
| Устойчивость к сбоям API: retry с экспоненциальной задержкой, таймауты, кеш «данные на вчера» | реализовано | [lib/brokers/http.ts](lib/brokers/http.ts), [lib/brokers/cache.ts](lib/brokers/cache.ts) |
| Токены брокеров: AES-256-GCM в БД, на клиент не уходят | реализовано | [lib/encryption.ts](lib/encryption.ts) |
| Импорт CSV/Excel отчётов через Yandex Object Storage | заготовка | [lib/storage.ts](lib/storage.ts) |
| UI: экраны, состояния, три темы, маскот | реализовано | [docs/screens.md](docs/screens.md), [docs/ui-kit.md](docs/ui-kit.md) |
| Детский режим: демо-портфель на реальных ценах MOEX, копилка, вклад, 4 курса с квизами | реализовано | [docs/child-mode.md](docs/child-mode.md) |
| Безопасность: согласие, rate limiting, audit_log | реализовано | [docs/security.md](docs/security.md) |
| Тарифы Free/Pro: лимиты в API, ЮKassa с recurring, вебхук, grace period | реализовано | [docs/billing.md](docs/billing.md) |
| Юридический контур: документы /legal/*, согласия в журнале, cookie-баннер, маркировка | реализовано | [docs/legal.md](docs/legal.md) |
| CI/CD и два окружения (staging/production) | реализовано | [docs/ci-cd.md](docs/ci-cd.md), [infra/](infra/README.md) |
| Транзакции покупок/продаж, себестоимость по FIFO | в бэклоге | [docs/roadmap.md](docs/roadmap.md) |

Полное описание продукта — [docs/product.md](docs/product.md).

---

## Стек

| Слой | Технология | Почему так |
|---|---|---|
| Frontend + Backend | Next.js 14 (App Router, TypeScript) | один процесс и один деплой: SSR-страницы + API routes, меньше инфраструктуры для MVP |
| БД | PostgreSQL (Yandex Cloud Managed) | managed-бэкапы, connection pooler, привычный SQL, `jsonb` для метаданных активов |
| ORM | Prisma | типобезопасные запросы, миграции, генерация клиента под TS |
| Auth | NextAuth.js (Auth.js) v4 | готовый OAuth-провайдер (Google) + собственный credential-провайдер на bcrypt |
| Хостинг | Yandex Cloud Compute VM + Docker | предсказуемый процесс, полный контроль над Node и окружением |
| Файлы | Yandex Object Storage (S3 API) | отчёты брокеров не должны лежать в контейнере и в git |
| Платежи | ЮKassa (подписка) | модель `YOOKASSA_*` в окружении, интеграция в бэклоге |

---

## Структура репозитория

```
invest/
├── app/
│   ├── (auth)/            # вход/регистрация: /login
│   ├── (dashboard)/       # «взрослый» контур: /dashboard/**
│   ├── (child)/           # детский режим: /child/**
│   ├── api/               # REST-эндпоинты
│   ├── layout.tsx         # корневой layout, метаданные
│   └── page.tsx           # «/» → редирект по роли
├── components/
│   ├── ui/                # Card, Button, Badge, ProgressBar, Table, Skeleton,
│   │                      # EmptyState, ErrorState, Mascot
│   ├── screens/           # блоки экранов: таблица портфеля, график, календарь,
│   │                      # импорт, брокеры, квиз, настройки
│   └── themes/            # tokens.css (3 темы), ThemeProvider, ThemeSwitcher
├── lib/                   # доменная логика и инфраструктура (см. docs/code-map.md)
│   ├── brokers/           # адаптеры брокеров, кеш, парсеры отчётов
│   └── screens/           # сборка данных для экранов (dashboard, asset, calendar…)
├── prisma/                # schema.prisma, seed, migrations
├── public/mascot/         # Мия: 5 поз (SVG)
├── scripts/               # validate-infra.mjs — проверка YAML compose и workflows
├── tests/                 # юнит-тесты (vitest): нормализация, лимиты, шифрование
├── types/                 # augmentation для next-auth
├── infra/                 # окружения: compose, nginx, env-шаблоны, скрипты деплоя
├── .github/               # CI (ci.yml), деплой (deploy.yml), составное действие SSH
├── middleware.ts          # защита роутов + лимиты на edge
├── Dockerfile             # standalone-сборка для VM
└── docs/                  # документация проекта
```

Назначение каждого файла — [docs/code-map.md](docs/code-map.md).

---

## Три правила данных (нарушение = баг)

1. **Цена актива не хранится в `Asset`.** Источник истины — последняя `Valuation`
   (`date desc, createdAt desc`). В `Asset` нет ни `currentPrice`, ни `currentValue`.
2. **Доходность не хранится в БД.** Любая доходность/P&L считается на лету в
   [lib/portfolio-metrics.ts](lib/portfolio-metrics.ts) из `Valuation` + `Cashflow`.
   Если агрегация станет дорогой — кэшируем-on-read, а не колонкой.
3. **История не удаляется.** Закрытие актива = `status = closed` + `closedAt`.
   `Valuation` и `Cashflow` имеют `onDelete: Restrict`: случайно удалить позицию
   с историей выплат Prisma не даст.

Подробно, с инвариантами и индексами — [docs/data-model.md](docs/data-model.md).

---

## Роли

| Роль | Что видит | Ограничения |
|---|---|---|
| `parent` | свои портфели, активы, денежные потоки, детский контур своих детей | не видит /admin |
| `child` | только детский режим `/child` (учебный портфель, цели) | нет доступа к реальным деньгам, `/dashboard` редиректит в `/child` |
| `admin` | доступ к данным всех пользователей, `/admin` | сервисная роль, не для повседневной работы |

Матрица доступа и порядок проверок — [docs/access-control.md](docs/access-control.md).
Шифрование токенов, согласие и журнал доступа — [docs/security.md](docs/security.md).

---

## Интеграции с брокерами

Данные приходят двумя путями: **API-адаптеры** (ALOR, Т-Инвестиции, Финам, БКС)
и **разбор отчётов** (Сбер, ВТБ, Альфа — CSV/Excel/HTML с предпросмотром и
правкой маппинга колонок).

```
app/api/brokers/[broker]/{portfolio,operations,test-connection}  ← API-адаптеры
app/api/brokers/reports/preview                                  ← парсеры отчётов
lib/brokers/adapters/*  lib/brokers/parsers/*  lib/brokers/cache.ts
```

Принципы:

- **Токены не уходят на клиент.** Все вызовы — в серверных роутах; токен
  шифруется AES-256-GCM и расшифровывается только в момент запроса к брокеру.
- **Сбой брокера не роняет приложение.** Ошибка превращается в типизированный
  `BrokerResult`; при недоступности API отдаётся последний снимок с пометкой
  «данные на вчера» (`BrokerSnapshot`).
- **Retry 3 попытки** с экспоненциальной задержкой и таймаутом 10 с (у
  Т-Инвестиций отчёт `GetBrokerReport` асинхронный: generate → task_id → polling).
- **Парсеры не падают на плохих данных:** ошибки построчно (номер строки +
  причина), файл до 10 МБ, валидные строки импортируются.

Подробности, таблица «брокер → режим → ограничения» и примеры ошибок —
[docs/brokers.md](docs/brokers.md).

---

## Дизайн-система

Оформление строится на **CSS-переменных** и трёх темах: `dark` (по умолчанию),
`light`, `game` — для детского режима. Переключение через `next-themes`:
атрибут `data-theme` на `<html>`, без перезагрузки и без мигания (тема
применяется до первой отрисовки). Детский контур прибит к `game` каскадом на
поддереве — ребёнок не может «выпасть» из игровой темы.

```
components/themes/tokens.css         токены + три темы (единственный источник значений)
components/themes/ThemeProvider.tsx  next-themes: data-theme
components/themes/ThemeSwitcher.tsx  переключатель тем (взрослый контур)
components/layout/*                  Sidebar, Header, MobileNav, Breadcrumbs, ChildNav
components/ui/*                      Card, Button, Badge, ProgressBar, Table,
                                     Skeleton, EmptyState, ErrorState, Mascot,
                                     Input, Select, Tabs, Dialog, Sheet, Toast, Tooltip
lib/nav.ts                           единственный список адресов навигации
app/(dashboard)/dashboard/design/    живая витрина всех компонентов и тем
app/ui-kit/                          витрина примитивов и доменных компонентов
public/mascot/mia-*.svg              Мия: 5 поз (hello, explain, success, error, waiting)
```

Принципы:

- **Компонент не знает цвета.** В `*.module.css` — только семантические
  переменные (`--bg-surface`, `--text-muted`), никаких hex-значений.
- **Ориентиры:** Snowball (воздух, карточки), Apple HIG (типографика, ритм
  отступов 4/8/12…80, скругления), CSFOLDER (плотные таблицы, табличные цифры).
- **Три состояния данных обязательны:** загрузка (`Skeleton`), пусто
  (`EmptyState`), ошибка (`ErrorState` с повтором). Числа — `tabular-nums`,
  чтобы не дёргать макет при обновлении.
- **Доступность:** видимый фокус, контраст ≥ 4.5:1, статус не только цветом,
  площадь нажатия ≥ 40×40 px (в `game` — 48×48), анимации отключаются при
  `prefers-reduced-motion`.

Токены, пропсы компонентов и чеклист нового экрана — [docs/ui-kit.md](docs/ui-kit.md).
Мия и требования к иллюстрациям — [docs/mascot.md](docs/mascot.md).

---

## Экраны

Семь экранов MVP: портфель, карточка актива, календарь выплат, импорт отчёта,
брокеры, детский режим, настройки. Данные собираются на сервере
(`lib/screens/*`), клиентских компонентов шесть и все они интерактивные.

```
/dashboard              портфель: стоимость, доход за год, ближайшая выплата, таблица
/asset/[id]             график оценок, история выплат, доходность, комиссии
/dashboard/calendar     календарь дивидендов: месяц/список, прогноз vs получено
/dashboard/import       drag-and-drop, маппинг колонок, построчные ошибки
/dashboard/brokers      API-брокеры (токен) и парсеры (отчёт)
/child                  игра: копилка, вклад, демо-портфель, квиз, маскот
/dashboard/settings     темы, детский аккаунт, тариф
```

Ключевые свойства: агрегация главного экрана кешируется на 60 с с тегом
`dashboard` (после импорта тег сбрасывается); при недоступности БД показывается
последний снимок с меткой «данные на вчера»; импорт не падает на битых строках и
не создаёт дублей при повторной загрузке. Подробно — [docs/screens.md](docs/screens.md).

Посмотреть интерфейс без базы: `npm run dev` и открыть `/demo` — все семь экранов
на одной странице, на фиксированных данных, с рабочим переключателем тем.

Витрина компонентов — `/ui-kit`: все примитивы и доменные компоненты, включая
блок «три темы рядом» (одна композиция в `data-theme="dark|light|game"`).
Страница закрыта от индексации и не входит в навигацию продукта.

---

## Быстрый старт

Самый быстрый способ увидеть живое приложение — GitHub Codespaces (Node 20 +
PostgreSQL 16 поднимаются сами, браузер открывается на порту 3000):

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/xeontwo15-netizen/invest_portfolio)

Подробнее о трёх способах запуска (Codespaces, локальный Docker, Yandex Cloud) —
[`docs/run-online.md`](docs/run-online.md).

```bash
# 0. Node.js 20+ и PostgreSQL 15+
node -v

# 1. зависимости
npm ci

# 2. окружение
cp .env.example .env.local     # Windows: copy .env.example .env.local
# заполните DATABASE_URL, DIRECT_DATABASE_URL, NEXTAUTH_SECRET, BROKER_ENCRYPTION_KEY

# 3. схема и демо-данные
npx prisma generate
npx prisma db push             # схема; migrate deploy требует починки миграций
npm run db:seed                # parent@example.com / child@example.com

# 4. запуск
npm run dev                    # http://localhost:3000
```

Демо-пользователи после seed: `parent@example.com` и `child@example.com`,
пароль — `SEED_PASSWORD` (по умолчанию `Password123!`). Пользователь `child`
привязан к `parent` через `parentId` и попадает в детский режим.

Полезные команды:

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер |
| `npm run build` | `prisma generate` + production-сборка |
| `npm start` | запуск собранного приложения |
| `npm run lint` | ESLint (next/core-web-vitals) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | юнит-тесты (vitest, без базы данных) |
| `npm run test:coverage` | то же с покрытием `lib/**` |
| `npm run validate:infra` | проверка YAML: compose-файлы, workflows, action |
| `npm run prisma:migrate` | `prisma migrate deploy` (в CI/на сервере) |
| `npm run db:seed` | демо-данные |

---

## Переменные окружения

Все значения и комментарии — в [.env.example](.env.example). Минимум для запуска:

| Переменная | Зачем |
|---|---|
| `DATABASE_URL` | подключение через pooler (порт 6432), `sslmode=require` |
| `DIRECT_DATABASE_URL` | прямой доступ к primary (5432) — только для миграций |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | сессии и редиректы NextAuth |
| `BROKER_ENCRYPTION_KEY` | AES-256-GCM для токенов брокеров (32 байта) |
| `BROKER_APP_NAME` | имя приложения в заголовке `x-app-name` (Т-Инвестиции, Финам) |
| `ALOR_OAUTH_URL` | только для тестового контура ALOR (по умолчанию прод) |
| `BCS_BASE_URL`, `BCS_TOKEN_PATH`, `BCS_PORTFOLIO_PATH`, `BCS_OPERATIONS_PATH`, `BCS_LIMITS_WS_URL` | БКС в переходном периоде: пути могут меняться, переопределяются без релиза |
| `GOOGLE_CLIENT_ID/SECRET` | опционально, без пары провайдер не включается |
| `YC_STORAGE_*` | бакет для отчётов брокеров |
| `YOOKASSA_*` | платежи (в бэклоге) |

`lib/env.ts` валидирует окружение через zod: при старте в runtime приложение упадёт
с понятной ошибкой, если чего-то нет; на этапе `next build` подставляются заглушки,
поэтому сборка не требует секретов.

---

## Docker и деплой

```bash
docker build -t invest-tracker .
docker run -p 3000:3000 --env-file .env invest-tracker
```

- сборка — `output: 'standalone'`, рантайм-образ ~200 МБ без dev-зависимостей;
- healthcheck бьёт в `/api/health` (проверяет и БД);
- миграции не накатываются в рантайме: отдельный job `npx prisma migrate deploy`;
- пошаговая инструкция для Yandex Cloud (VM, Managed PostgreSQL, Object Storage,
  секреты, бэкапы, мониторинг) — [docs/deployment.md](docs/deployment.md).

---

## Процесс разработки и деплой

```
feature/*  ──PR──▶  develop  ──авто──▶  staging  (миграции автоматически)
                        │
                   merge в main
                        │
                    тег vX.Y.Z  ──ручное подтверждение──▶  production
                                                   (миграции — по отдельной команде)
```

| Что | Где | Правила |
|---|---|---|
| Проверки на PR | `.github/workflows/ci.yml` | lint → typecheck → тесты → схема Prisma → сборка; пуш в защищённые ветки запрещён |
| Деплой | `.github/workflows/deploy.yml` | staging — на каждый push в `develop`, прод — по тегу и только после approval |
| Окружения | [infra/](infra/README.md) | Compose + nginx + скрипты; секреты из Lockbox, в git только шаблоны |
| Миграции | `deploy.sh` | staging — авто; production — только при `confirm_migrate=yes` вручную |
| Откат | `deploy.sh` | предыдущий образ в `.current-image`, автоматический откат при провале health/smoke |

Перед выкатом на прод проходим [docs/prod-checklist.md](docs/prod-checklist.md),
подробности процесса — [docs/ci-cd.md](docs/ci-cd.md).

---

## Документация

| Документ | О чём |
|---|---|
| [docs/product.md](docs/product.md) | зачем продукт, для кого, сценарии, границы MVP |
| [docs/architecture.md](docs/architecture.md) | слои, поток запроса, почему такие решения |
| [docs/data-model.md](docs/data-model.md) | сущности, инварианты, индексы, миграции |
| [docs/api.md](docs/api.md) | REST-эндпоинты, форматы, коды ошибок, примеры |
| [docs/access-control.md](docs/access-control.md) | роли, детский режим, порядок проверок |
| [docs/child-mode.md](docs/child-mode.md) | детский режим: модели, тарифы, котировки MOEX, курсы, баллы и бейджи |
| [docs/deployment.md](docs/deployment.md) | две VM, Compose, nginx, секреты из Lockbox, бэкапы |
| [docs/billing.md](docs/billing.md) | тарифы, лимиты, платежи ЮKassa, вебхук, автопродление, grace period |
| [docs/legal.md](docs/legal.md) | документы /legal/*, согласия и журнал, маркировка «не инвестрекомендация», чек-лист запуска |
| [docs/ci-cd.md](docs/ci-cd.md) | ветки, PR-правила, GitHub Actions, политика миграций, откат |
| [docs/prod-checklist.md](docs/prod-checklist.md) | чек-лист «готов к production» |
| [docs/code-map.md](docs/code-map.md) | карта кода: файл → ответственность |
| [docs/roadmap.md](docs/roadmap.md) | этапы, бэклог, принятые и отложенные решения |
| [docs/brokers.md](docs/brokers.md) | интеграции: адаптеры API, парсеры отчётов, retry, кеш |
| [docs/security.md](docs/security.md) | безопасность: auth-флоу, шифрование токенов, лимиты, audit_log, чек-лист |
| [docs/ui-kit.md](docs/ui-kit.md) | дизайн-система: токены, темы, компоненты с пропсами, a11y |
| [docs/screens.md](docs/screens.md) | экраны: маршруты, состояния, серверные/клиентские границы, чек-лист приёмки |
| [docs/mascot.md](docs/mascot.md) | Мия: характер, канон внешности, пять поз, требования к SVG |
| [docs/glossary.md](docs/glossary.md) | термины домена |

---

## Как мы пишем код (договорённости)

- **Каждый нетривиальный модуль начинается с комментария-контракта**: что делает файл,
  какие инварианты держит, чего он *не* делает. Пример — [lib/portfolio-metrics.ts](lib/portfolio-metrics.ts).
- **Комментарии объясняют «почему», а не «что».** Строка `// orderBy date desc` бесполезна;
  полезно — «берём последнюю оценку, потому что цена в Asset не хранится (правило 1)».
- **TODO помечается причиной и направлением**: `// TODO(FX): конвертация по курсу ЦБ на дату`.
- **Бизнес-логика живёт в `lib/`, а не в route handlers.** Роут — это HTTP-обвязка:
  аутентификация → валидация → проверка доступа → вызов доменной функции → JSON.
- **Валидация — только через zod-схемы** из [lib/validation.ts](lib/validation.ts);
  в роутах не должно быть ручных `Number(...)`-проверок.
- **Названия таблиц и колонок — snake_case** (`@@map`/`@map`), код — camelCase.
- Ошибки API — единый конверт `{ error: { code, message, details? } }`, успех — `{ data }`.

---

## Статус проекта

Готово: схема данных, доступ, API, метрики, интеграции с брокерами, безопасность
(шифрование токенов, согласие + `audit_log`, rate limiting, ревалидация сессии), дизайн-система
(три темы + компоненты + витрина `/dashboard/design`), Docker, документация и
продуктовые экраны — портфель, карточка актива, календарь выплат, импорт отчётов,
брокеры, детский режим, настройки, со всеми состояниями
(загрузка/пусто/ошибка/данные-на-вчера).

Дальше: биллинг (ЮKassa), `Transaction` для точной себестоимости, валютный
пересчёт, синхронизация API-брокеров по расписанию — см.
[docs/roadmap.md](docs/roadmap.md).

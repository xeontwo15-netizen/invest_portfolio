# API

REST поверх Next.js route handlers. Базовый путь — `/api`. Формат — JSON (`Content-Type: application/json`).
Аутентификация — cookie-сессия NextAuth (`next-auth.session-token`); отдельного API-токена пока нет.

## Конверт ответа

Успех:

```json
{ "data": { "...": "..." } }
```

Ошибка:

```json
{ "error": { "code": "validation_error", "message": "Некорректные данные", "details": { "fieldErrors": {} } } }
```

| `code` | HTTP | Когда |
|---|---|---|
| `unauthorized` | 401 | нет сессии |
| `forbidden` | 403 | сессия есть, прав нет (в т.ч. чужой объект — не светим существование) |
| `validation_error` | 422 | не прошла zod-схема, `details` — `ZodError.flatten()` |
| `not_found` | 404 | `P2025` — объект удалён между чтением и записью |
| `conflict` | 409 | `P2002` (нарушен unique) или `P2003` (есть связанные записи) |
| `internal` | 500 | непредвиденное; тело без деталей, стек — в логах |

Все ошибки собираются в `route()`-обёртке (`lib/api.ts`), в обработчиках `try/catch` не пишем.

## Пагинация

`?page=1&limit=50` — `page` с 1, `limit` по умолчанию 50, максимум 200. Ответ со списком:

```json
{ "data": { "items": [], "page": 1, "limit": 50, "total": 128 } }
```

## Эндпоинты

### `GET /api/health`

Без авторизации. Проверяет БД (`SELECT 1`).

```json
{ "status": "ok", "db": "up", "ts": "2026-12-05T19:00:00.000Z" }
```

При недоступной БД — `503 {"status":"degraded","db":"down"}`. Используется
`HEALTHCHECK` в Dockerfile и балансировщиком Yandex Cloud.

### `GET /api/portfolios`

Список портфелей пользователя (`admin` — все), сортировка: дефолтный, затем по дате
создания; в каждом — `_count.assets`.

```json
{ "data": { "items": [ { "id": "clx…", "name": "Основной", "baseCurrency": "RUB", "isDefault": true, "_count": { "assets": 12 } } ] } }
```

### `POST /api/portfolios`

Роли: `parent`, `admin`.

```json
{ "name": "ИИС", "baseCurrency": "RUB", "isDefault": true }
```

`isDefault: true` снимает флаг с остальных портфелей пользователя в одной транзакции.
`201` + созданный портфель.

### `GET /api/assets`

Роли: любой авторизованный.

| Параметр | Значения | По умолчанию |
|---|---|---|
| `portfolioId` | id портфеля (проверяется доступ) | все доступные |
| `status` | `open` \| `closed` | все |
| `type` | одно из 11 типов | все |
| `q` | поиск по `name`/`ticker`, без учёта регистра | — |
| `page`, `limit` | пагинация | 1 / 50 |

Сортировка: `openedAt desc, createdAt desc`.

### `POST /api/assets`

Роли: `parent`, `admin`.

```json
{
  "portfolioId": "clx…",
  "type": "stock",
  "subtype": "ordinary",
  "name": "Сбербанк",
  "ticker": "SBER",
  "currency": "RUB",
  "quantity": "100",
  "unit": "pcs",
  "openedAt": "2024-03-15",
  "metadata": { "isin": "RU0009029540" }
}
```

`201` + актив. **Цены здесь нет** — первая стоимость приходит отдельным
`POST /api/assets/{id}/valuations`. `quantity` — строка с числом (Decimal сериализуется
строкой, чтобы не терять точность).

### `GET /api/assets/{id}`

```json
{
  "data": {
    "asset": { "id": "…", "portfolioId": "…", "status": "open", "type": "stock", "name": "Сбербанк", "currency": "RUB", "quantity": "100" },
    "metrics": {
      "assetId": "…", "currency": "RUB", "quantity": "100",
      "latestValuation": { "date": "2026-12-01", "price": "318.5", "value": "31850", "currency": "RUB" },
      "currentValue": "31850", "costBasis": "25000",
      "incomeReceived": "1200", "incomePlanned": "860",
      "unrealizedPnl": "6850", "totalReturnPct": 32.2
    }
  }
}
```

### `PATCH /api/assets/{id}`

Роли: `parent`, `admin`. **Только закрытие позиции** (DELETE намеренно отсутствует).

```json
{ "closedAt": "2026-12-01" }
```

`closedAt` опционален (по умолчанию — сегодня). Возвращает обновлённый актив.
`Valuation` и `Cashflow` остаются; удалить актив с историей БД не даст (`P2003` → 409).

### `GET /api/assets/{id}/valuations`

История оценок, `date desc, createdAt desc`, с пагинацией.

### `POST /api/assets/{id}/valuations`

Роли: `parent`, `admin`. `upsert` по `(assetId, date, source)` — повторный импорт того же
отчёта не создаёт дубликат.

```json
{
  "date": "2026-12-01",
  "price": "318.5",
  "value": "31850",
  "source": "broker",
  "commission": "4.5",
  "exchangeCommission": "1.2"
}
```

`value` обязателен, `price` — опционален. `currency` по умолчанию берётся из актива.
`201` + запись (созданная или обновлённая).

### `GET /api/cashflows`

Роли: любой авторизованный. Фильтры: `assetId`, `status`, `from`, `to` (по `dateExpected`,
ISO-дата), `page`, `limit`. Сортировка `dateExpected desc`.

### `POST /api/cashflows`

Роли: `parent`, `admin`.

```json
{
  "assetId": "…",
  "type": "dividend",
  "amount": "430",
  "dateExpected": "2026-12-20",
  "status": "expected",
  "recurrence": "annual",
  "note": "дивиденд за 2025"
}
```

`201` + запись. Доходные типы (`dividend`, `coupon`, `rent`, `interest`) учитываются
в метриках; `withdrawal`/`fee` — с отрицательным `amount`.

### Брокеры

Все роуты группы `/api/brokers` доступны только `parent` и `admin`: ребёнок не
видит реальных денег. Токены брокера пишутся в БД только в зашифрованном виде
(AES-256-GCM) и **никогда** не возвращаются в ответах.

#### `GET /api/brokers`

Список подключений пользователя (без токенов) + каталог поддерживаемых брокеров.

```json
{
  "data": {
    "connections": [
      { "id": "…", "broker": "tinkoff", "label": null, "status": "active",
        "externalAccountId": "2000123456", "lastSyncedAt": "2026-12-05T09:10:00.000Z" }
    ],
    "brokers": [
      { "broker": "alor", "label": "ALOR OpenAPI", "integration": "api", "sandbox": true },
      { "broker": "sber", "label": "Сбер Инвестиции", "integration": "parser", "sandbox": false }
    ]
  }
}
```

#### `POST /api/brokers`

```json
{ "broker": "tinkoff", "token": "t.…", "refreshToken": "…", "accountId": "2000123456", "label": "Основной", "consent": true }
```

`consent: true` обязателен: сервер не принимает подключение без явного согласия
передавать токен брокеру (`422 validation_error`, `details[0].path = ["consent"]`).
Факт согласия пишется в `audit_log` (`action = broker_token_shared`, IP и
user-agent берутся из запроса).

`201` + подключение без секретов. Повторный POST для того же `(брокер, счёт)` —
пере-авторизация существующей записи, а не дубль.

#### `POST /api/brokers/{broker}/test-connection?connectionId=…`

`200` + `{ ok: true }` при успехе. Недоступность API — не 5xx, а `200` +
`{ ok: false, message }`: это ожидаемое состояние, а не ошибка клиента.

#### `GET /api/brokers/{broker}/portfolio?connectionId=…`

Портфель через адаптер. При сбое брокера — `200` с последним снимком и пометками
`cached: true`, `cachedAt`, `warning`. Совсем без данных — `502` с кодом причины
(`auth` → `401/403`, `timeout` → `504`, `rate_limit` → `429`).

#### `GET /api/brokers/{broker}/operations?connectionId=…&from=…&to=…`

Операции (денежные потоки) за окно. По умолчанию 90 дней, максимум 3 года.

#### `POST /api/brokers/reports/preview`

`multipart/form-data`: `file` (CSV/Excel/HTML, ≤ 10 МБ), `broker` (необязательно),
`mapping` (необязательно, JSON `{ "роль": "заголовок колонки" }`).

Ничего не пишет в БД — возвращает нормализованные строки для предпросмотра.
Пользователь правит маппинг и отправляет файл повторно.

```json
{
  "data": {
    "broker": "vtb", "format": "csv",
    "columns": ["Дата операции", "Код актива", "Количество", "Цена"],
    "detectedMapping": { "date": "Дата операции", "ticker": "Код актива" },
    "mapping": { "date": "Дата операции", "ticker": "Код актива", "quantity": "Количество" },
    "stats": { "rows": 512, "assets": 14, "cashflows": 96, "skipped": 402 },
    "assets": [], "cashflows": [], "assetsTotal": 14, "cashflowsTotal": 96,
    "errors": [{ "row": 148, "column": "Дата", "message": "некорректная дата" }],
    "errorsTruncated": false
  }
}
```

Коды: `413` — файл больше 10 МБ, `415` — не multipart, `422` — файл не разобран
(`parse`), `400` — некорректный `broker`.

#### `POST /api/brokers/reports/import`

Тот же `multipart/form-data`, что у `/preview`, плюс необязательный `portfolioId`.
Разбирает файл и **пишет** нормализованные данные в портфель.

```json
{
  "data": {
    "portfolioId": "…", "broker": "vtb", "format": "csv",
    "created": { "assets": 12, "valuations": 12, "cashflows": 96 },
    "updated": { "assets": 2 },
    "errors": [{ "row": 0, "message": "Актив «…»: валюта USDT не поддерживается" }],
    "errorsTruncated": false,
    "skippedCashflows": []
  }
}
```

Идемпотентность: актив ищется по имени или `metadata.externalId`, оценка —
upsert по уникальному `(assetId, date, source='import')`, выплата — по
`(assetId, type, dateExpected, amount)`. Повторная загрузка того же файла не
создаёт дублей. Успешный импорт сбрасывает кеш агрегатов (`revalidateTag('dashboard')`).

Коды: `201` — импорт выполнен (возможно частично), `409 no_portfolio` — некуда
писать, `413/415/422` — как у `/preview`, `500 import_failed` — прерывание записи
(часть строк уже записана; повтор безопасен).

### Детские аккаунты

Только `parent` и `admin`. Пароль ребёнка хешируется bcrypt и никогда не
возвращается.

#### `GET /api/child-accounts`

`{ "data": { "items": [{ "id", "name", "email", "createdAt" }] } }`

#### `POST /api/child-accounts`

```json
{
  "name": "Аня",
  "email": "anya@example.com",
  "password": "…8+ символов…",
  "childAge": 10,
  "parentalConsent": true
}
```

`201` + созданный аккаунт и версия родительского согласия:

```json
{ "data": { "item": { "id", "name", "email", "createdAt" },
            "consent": { "type": "parental_child", "version": "1.0" } } }
```

Создаётся пользователь с `role: "child"`, `parentId` текущего родителя и
`ChildProfile` с `consentGivenByParent`, `consentVersion`, `consentAt` — это
единственная дверь в детский контур. Согласие пишется в `audit_log` **в той же
транзакции** (`consent_type = parental_child`, `subject_user_id` = id ребёнка).

Ошибки: `409 email_taken` — email занят; `422 validation_error` — нет
`parentalConsent: true` или возраст вне 6–17.

#### `DELETE /api/child-accounts?id=…`

Отвязывает ребёнка (`parentId = null`), а не удаляет: история ребёнка остаётся,
родитель теряет доступ к детскому режиму этого аккаунта. Отвязанный ребёнок не
может войти (проверка в `authorize` и ревалидация сессии в `lib/rbac.ts`).

#### `GET /api/child-accounts` — прогресс обучения

Каждый ребёнок в списке приходит с агрегатом прогресса курсов (никаких сумм —
только оценки квизов):

```json
{ "data": { "items": [ { "id": "…", "name": "Аня", "email": "anya@example.com",
  "progress": {
    "lessons": 3, "points": 140, "badges": 1,
    "lastActivityAt": "2026-12-05T19:00:00.000Z",
    "lessonsDetail": [ { "courseId": "what-is-stock", "levelId": "basics",
                         "score": 4, "total": 4, "badge": "gold",
                         "updatedAt": "2026-12-05T19:00:00.000Z" } ] } } ] } }
```

### Детский режим (виртуальные деньги)

Всё ниже живёт в таблицах `child_*` и не пересекается с реальным портфелем.
Полное описание — [child-mode.md](child-mode.md).

Общее для всех роутов: `requireUser` → `assertChildAccess` (свой ребёнок,
ребёнок родителя или admin) → проверка тарифа (`free`/`pro`).

#### `GET /api/child/portfolio`

Демо-портфель, котировки и «магазин» учебных акций:

```json
{ "data": { "portfolioId": "…", "balance": 5200, "investedValue": 4700,
  "totalValue": 9900, "totalProfit": -100, "totalProfitPercent": -1,
  "tradesCount": 2, "tradesLimit": 3, "tradesLeft": 1,
  "assets": [ { "id": "…", "type": "stock", "name": "Сбербанк", "ticker": "SBER",
                "quantity": 10, "buyPrice": 280, "currentPrice": 285.5,
                "value": 2855, "profit": 55, "profitPercent": 1.96 } ],
  "quotes": { "source": "moex", "asOf": "2026-12-05T10:00:00.000Z", "mixed": false },
  "shop": [ { "ticker": "SBER", "name": "Сбербанк", "price": 285.5, "source": "moex" } ] } }
```

`quotes.source = "fallback"` означает, что биржа не ответила и цены учебные —
интерфейс обязан это показать.

#### `POST /api/child/portfolio` (и `/api/child/portfolio/trade`)

```json
{ "ticker": "SBER", "side": "buy", "quantity": 2 }
```

`200` + `{ trade, portfolio }`. Правила: `side=sell` требует достаточного
количества, сумма покупки ≤ баланса, на тарифе `free` — максимум 3 сделки
(`422 trade_limit_reached`). Средняя цена покупки пересчитывается.

#### `GET /api/child/piggy-bank` / `POST /api/child/piggy-bank`

`GET` → `{ goal: { goalName, targetAmount, currentAmount, remaining, percent, deadline, daysLeft } | null }`.

`POST` двумя формами:

```json
{ "goalName": "Велосипед", "targetAmount": 15000, "deadline": "2027-06-01" }
{ "amount": 500 }
```

Первая ставит/меняет цель, вторая переводит виртуальные деньги из демо-баланса
в копилку (`422` при недостатке денег). События: `child_piggy_goal_set`,
`child_piggy_deposit`.

#### `GET /api/child/deposit` / `POST /api/child/deposit`

`GET` → счётчик вкладов, `POST` открывает вклад:

```json
{ "amount": 1000, "termMonths": 12, "ratePercent": 12 }
```

Ставка — одна из `6 | 8 | 12 | 16`, срок 2–60 месяцев, минимум 100 ₽
(`422 invalid_rate` / `422` с текстом ошибки). Проценты капитализируются
каждый месяц; ответ содержит `finalAmount`, `interest` и точки `monthly`.

#### `GET /api/child/course` / `POST /api/child/course`

`GET ?courseId=…&levelId=…` — контент уровня: карточки и вопросы **без
правильных ответов**. Без параметров — список курсов, уровней и прогресс.

`POST` — отправка ответов:

```json
{ "courseId": "what-is-stock", "levelId": "basics",
  "answers": [ { "questionId": "q1", "optionIndex": 2 } ] }
```

`200`:

```json
{ "data": { "score": 3, "total": 4, "badge": "silver", "points": 40,
  "passed": true, "bestScore": 3,
  "feedback": { "mood": "success", "text": "…" },
  "results": [ { "questionId": "q1", "correct": true, "correctIndex": 2,
                 "explanation": "…" } ] } }
```

Прогресс хранит лучший результат; открытие следующего уровня — после
`completedAt != null`. `403`/`422` — курс недоступен по тарифу или уровни не
найдены.

#### `GET /api/child/profile` / `PATCH /api/child/profile`

`GET` → `{ childId, profile, plan }`. `PATCH` — только родитель/admin
(`403 forbidden_for_child` для ребёнка): `{ displayName?, ageGroup?, avatarId?,
consent? }`.
### Платежи и подписка

#### `POST /api/payments/checkout`

Создаёт платёж ЮKassa и возвращает ссылку на страницу оплаты. Только
parent/dmin, лимит 5 попыток в минуту (scope: payments).

`json
// запрос
{ "interval": "year" }

// 201
{ "data": { "paymentId": "cm...", "amount": 2990,
            "confirmationUrl": "https://yoomoney.ru/checkout/payments/v2/contract?orderId=...",
            "status": "pending" } }
`

503 payments_not_configured — ключи ЮKassa не заданы (норма для локальной
разработки). Тариф этим роутом **не** меняется: Pro включает только вебхук.

#### `GET /api/payments/checkout`

Последние 10 платежей пользователя: { payments: [{ id, amount, status,
interval, description, methodTitle, paidAt, createdAt }] }.

#### `POST /api/payments/subscription`

{ "action": "cancel" } — отключает автопродление, Pro доживает оплаченный
период. { "action": "resume" } — возвращает продление. 404 no_subscription,
если подписки нет.

#### `GET /api/payments/subscription`

{ plan, planLabel, state, interval, periodEnd, graceUntil, cancelAtPeriodEnd,
limits, prices } — ровно то, что рисует блок «Тариф». state:
ree | active | grace | canceled | expired.

#### `POST /api/payments/webhook`

Публичный вебхук ЮKassa. Тело не доверяем: берём object.id и перечитываем
платёж через API. Ответы: 200 { ok: true, applied, status },
400 invalid_json, 503 provider_unavailable (тогда ЮKassa повторит
доставку). События efund.* игнорируются с 200.

#### `POST /api/payments/recurring`

Тик автопродления для cron. Требует заголовок x-cron-secret:
. Ответ: { ok, charged, failed, expired, skipped,
durationMs, at }. 503 cron_not_configured — секрет не задан,
403 forbidden — неверный секрет.

#### Лимиты тарифа

Пороговые значения и тексты — lib/plans.ts. При превышении любой
создающий роут отвечает:

`json
{ "error": { "code": "LIMIT_EXCEEDED",
             "message": "На тарифе «Бесплатный» можно вести 1 портфель. Оформите Pro, чтобы добавить ещё.",
             "details": { "limitKey": "portfolios", "limit": 1, "used": 1,
                          "plan": "free", "upgradeUrl": "/dashboard/settings#tariff" } } }
`

| Free | Pro |
| --- | --- |
| 1 портфель, 20 активов, 1 подключение брокера | 5 портфелей, без лимита активов и брокеров |
| вводный курс ребёнку, 3 демо-сделки | все курсы, безлимит демо-сделок |

Полный разбор — docs/billing.md.

### Согласия

#### `GET /api/consents`

Что пользователь подтвердил и на какую редакцию — для экрана «Документы и
согласия» и для выгрузки перед проверкой.

```json
{ "data": {
  "items": [ { "id": "…", "type": "personal_data", "label": "Обработка персональных данных",
               "document": "pd-consent", "version": "1.0",
               "subjectUserId": null, "acceptedAt": "2026-12-05T20:00:00.000Z" } ],
  "documents": [ { "slug": "privacy", "title": "Политика …", "version": "1.0",
                   "effectiveDate": "05.12.2026" } ] } }
```

#### `POST /api/consents`

```json
{ "type": "cookie", "source": "banner" }
```

`201` + `{ type, version, document }`. Записывает `audit_log.action =
consent_recorded` с `consent_type`, `document_version`, IP и User-Agent.

- `personal_data` — согласие из формы регистрации;
- `broker_connection` / `broker_report` — из потока подключения брокера;
- `cookie` — из cookie-баннера (после явного «Принять аналитику»);
- `payment_terms` — при оформлении подписки.

`422 unknown_consent` — неизвестный тип; `422 use_child_accounts` — для
`parental_child` (оно фиксируется только вместе с созданием аккаунта);
`403 forbidden_for_child` — ребёнок не даёт согласий сам.

### Ограничение частоты запросов

На группы `/api/brokers/*` и `/api/import/*` действует лимит **10 запросов в
минуту на пользователя** (плюс грубый лимит по IP в Edge-middleware). Ответ при
превышении:

```json
{ "error": { "code": "rate_limit",
             "message": "Слишком много запросов. Разрешено 10 в минуту, повторите через 37 с.",
             "details": { "scope": "brokers", "limit": 10, "retryAfterSec": 37 } } }
```

Заголовки: `Retry-After: 37`, `X-RateLimit-Limit`, `X-RateLimit-Remaining: 0`,
`X-RateLimit-Reset`. Подробности и чек-лист — `docs/security.md`.

### Зарезервировано (не реализовано)

`POST /api/imports` (загрузка отчёта через presigned URL в Object Storage),
`POST /api/cashflows/{id}` (обновление статуса выплаты), `DELETE` нигде — по правилу
«история не удаляется».

## Пример: полный цикл через curl

```bash
BASE=http://localhost:3000

# 1. логин (NextAuth credentials, получаем cookie)
curl -s -c jar.txt -X POST $BASE/api/auth/callback/credentials \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'email=parent@example.com&password=Password123!&csrfToken=...'

# 2. портфель
curl -s -b jar.txt $BASE/api/portfolios

# 3. актив
curl -s -b jar.txt -X POST $BASE/api/assets -H 'Content-Type: application/json' \
  -d '{"portfolioId":"<id>","type":"stock","name":"Сбербанк","ticker":"SBER","quantity":"100","openedAt":"2024-03-15"}'

# 4. оценка → появляется currentValue
curl -s -b jar.txt -X POST $BASE/api/assets/<assetId>/valuations \
  -H 'Content-Type: application/json' -d '{"date":"2026-12-01","value":"31850"}'

# 5. дивиденд
curl -s -b jar.txt -X POST $BASE/api/cashflows -H 'Content-Type: application/json' \
  -d '{"assetId":"<assetId>","type":"dividend","amount":"430","dateExpected":"2026-12-20"}'
```

CSRF-токен для входа берётся из `GET /api/auth/csrf`; из браузера это делает `signIn()`
из `next-auth/react` — curl-пример только для отладки.

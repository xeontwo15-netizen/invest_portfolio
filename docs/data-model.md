# Модель данных

Схема: [prisma/schema.prisma](../prisma/schema.prisma). Правила, которые схема защищает,
важнее самих таблиц, поэтому начинаем с них.

## Инварианты

1. **Цена не хранится в `Asset`.** Текущая стоимость позиции = последняя `Valuation`
   (`date desc, createdAt desc`). В `Asset` нет `currentPrice`/`currentValue`/`yield`.
   Проверка: `latestValuationsByAsset` в [lib/portfolio-metrics.ts](../lib/portfolio-metrics.ts).
2. **Доходность не хранится.** Считается на лету: `(currentValue + income − costBasis) / costBasis × 100`.
   Нет колонки — нет расхождения между «сохранённой» и «правильной» доходностью.
3. **История не удаляется.** Закрытие = `status = closed` + `closedAt`. У `Valuation`
   и `Cashflow` — `onDelete: Restrict`, поэтому Prisma не даст удалить актив, пока у него
   есть оценки или выплаты.
4. **`Cashflow` переживает закрытие актива.** Дивиденды, полученные до продажи, остаются
   в отчётности; статус позиции на них не влияет.
5. **Импорт идемпотентен.** `@@unique([assetId, date, source])` на `Valuation` — повторная
   загрузка того же отчёта обновляет строку, а не дублирует её (`upsert` в
   `app/api/assets/[id]/valuations/route.ts`).
6. **Один дефолтный портфель на пользователя** — поддерживается приложением (`isDefault`
   сбрасывается у остальных в транзакции), а не constraint'ом БД: портфелей может быть
   много, «дефолтный» — ровно один по договорённости.

## Сущности

### User (auth + роли)

| Поле | Тип | Зачем |
|---|---|---|
| `id` | cuid | pk |
| `email` | unique | логин |
| `passwordHash` | string? | bcrypt; `null` для OAuth-only аккаунтов |
| `role` | `parent` \| `child` \| `admin` | контур доступа |
| `parentId` | string? → User | только для `child`: чей это ребёнок |
| `name`, `image`, `emailVerified` | | профиль и OAuth |

Связи: `children` — обратная сторона `parentId` (self-relation `UserHierarchy`,
`onDelete: SetNull`), плюс `portfolios`, `brokerConnections`, `accounts`, `sessions`.

### Portfolio

Владелец + название + базовая валюта + `isDefault`. `@@unique([userId, name])` —
два портфеля с одинаковым названием у одного пользователя запрещены.

### Asset

| Поле | Комментарий |
|---|---|
| `type` | `stock \| bond \| etf \| crypto \| deposit \| realty \| metal \| loan_given \| pension \| structured \| other` |
| `subtype` | свободная строка: `ofz`, `corporate`, `reit`, `stablecoin`… |
| `quantity` | `Decimal(28,10)` — дробное количество для крипты, граммы для металла |
| `unit` | `pcs` \| `g` \| `sqm` \| `contract` — как считать количество |
| `openedAt` / `closedAt` | даты (`@db.Date`); `closedAt` заполняется только вместе с `status = closed` |
| `status` | `open` \| `closed` |
| `metadata` | `jsonb`: `isin`, `couponRate`, `costBasis`, брокерские поля — всё, что не заслуживает колонки |

Индексы: `(portfolioId, status)` — основной экран, `type` — фильтры, `ticker` — поиск.

### Valuation (история оценок)

`date`, `price` (за единицу, опционально), `value` (стоимость всей позиции), `currency`,
`source` (`manual|broker|api|import`), `commission`, `exchangeCommission`.
Индексы: `(assetId, date desc)` — «последняя оценка», уникальный `(assetId, date, source)`.
Не удаляется (`onDelete: Restrict`).

### Cashflow (дивиденды, купоны, аренда…)

| Поле | Комментарий |
|---|---|
| `type` | `dividend \| coupon \| rent \| interest \| amortization \| deposit_topup \| withdrawal \| fee \| other` |
| `amount` | доходные типы положительны, `withdrawal`/`fee` — отрицательны |
| `currency` | по умолчанию валюта актива |
| `dateExpected` | дата ожидаемой выплаты (календарь строится по ней) |
| `dateActual` | дата фактического получения |
| `status` | `planned \| expected \| received \| partially_received \| missed \| cancelled` |
| `recurrence` | `none \| monthly \| quarterly \| semiannual \| annual \| irregular` — рецепт повтора, сами строки создаются отдельно |

Индексы: `(assetId, dateExpected)` — история по активу, `(status, dateExpected)` — календарь
и суммы «получено / запланировано».

### BrokerConnection

`broker` (enum `Broker`: `alor|tinkoff|finam|bcs|sber|vtb|alfa|other`), `encryptedToken` +
`encryptedRefreshToken` (AES-256-GCM, формат `v1.<iv>.<tag>.<ciphertext>` в base64url), `status`
(`active|expired|revoked|error`), `connectedAt`, `expiresAt`, `lastSyncedAt`.
`@@unique([userId, broker, externalAccountId])` — один внешний счёт = одна запись.

Токены расшифровываются только в момент вызова адаптера
(`lib/brokers/connections.ts`) и никогда не попадают в ответы API.

### BrokerSnapshot (кеш «данные на вчера»)

`connectionId`, `kind` (`SnapshotKind`: `portfolio | operations`), `payload` (jsonb —
нормализованные активы/потоки в формате адаптера), `itemCount`, `fetchedAt`.
Индекс `[connectionId, kind, fetchedAt desc]`.

Зачем отдельная таблица: при недоступности брокерского API пользователь должен
видеть вчерашний портфель, а не пустой экран. Хранятся последние 5 снимков на
каждый вид данных (`KEEP_PER_KIND` в `lib/brokers/cache.ts`); это кеш транспорта,
а не источник истины — в `Asset`/`Valuation` он попадает только после явного импорта.

### AuditLog (`audit_log`)

`userId` (nullable, `ON DELETE SET NULL` — история переживает удаление пользователя),
`actorRole` (`UserRole` на момент события), `action` (enum `AuditAction`:
`broker_token_shared | broker_report_shared | broker_sync | broker_connection_revoked |
child_account_created | child_account_unlinked | child_progress_recorded |
rate_limit_exceeded`), `broker`, `connectionId`, `ip`, `userAgent`, `metadata` (jsonb —
только безопасные поля: маска счёта, формат отчёта, счётчики), `createdAt`.

Индексы `[userId, createdAt desc]` (разбор по пользователю) и
`[action, createdAt desc]` (разбор по типу события). Токенов, полных номеров счетов и
паролей здесь нет by design — см. `docs/security.md`.

### ChildProgress (`child_progress`)

`childId` → `User` (`ON DELETE CASCADE`), `lessonId` (строка, например `money-basics`),
`stars` (0–3), `attempts`, `completed`, `createdAt`/`updatedAt`.
`@@unique([childId, lessonId])` — одна запись на урок; повторное прохождение увеличивает
`attempts` и не понижает `stars`. Индекс `[childId, updatedAt desc]` — «последнее занятие»
в карточке ребёнка у родителя.

### Auth-таблицы адаптера

`Account`, `Session`, `VerificationToken` — стандартные для `@auth/prisma-adapter`.
`Session` сейчас не используется (JWT-стратегия), но нужен для Google-провайдера в будущем.

## Как считаются метрики

`getPortfolioSnapshot(portfolioId)` — три параллельных запроса вместо N+1:

1. все активы портфеля;
2. `findMany` + `distinct: ['assetId']` по `date desc` → последняя оценка на актив;
3. `findMany` + `distinct: ['assetId']` по `date asc` → первая оценка (себестоимость);
4. `groupBy(assetId, status)` по доходным типам → суммы «получено» и «запланировано».

Затем на активе: `currentValue = latestValuation.value`,
`unrealizedPnl = currentValue − costBasis`,
`totalReturnPct = (currentValue + incomeReceived − costBasis) / costBasis × 100`.

Оговорки, зашитые в TODO в коде:

- **себестоимость** = `metadata.costBasis` (если брокер отдал) либо первая `Valuation`
  (приближение; настоящая себестоимость появится с сущностью `Transaction`);
- **валюты не конвертируются**: суммы складываются в «как есть», мультивалютный
  пересчёт — в roadmap (`CurrencyRate`).

## Миграции

История начинается двумя миграциями: `20261205120000_init` (доменная схема до
безопасности, сгенерирована `prisma migrate diff --from-empty`) и
`20261205120100_security_audit_and_child_progress` (`audit_log`, `child_progress`,
enum `AuditAction`). Первую можно применять на пустой базе как есть.

```bash
npx prisma migrate dev --name <change>     # локально: создаёт SQL + применяет
npm run prisma:migrate                     # prod/CI: prisma migrate deploy
npx prisma migrate status                  # что не применено
```

- Миграции лежат в `prisma/migrations/` и коммитятся вместе со схемой.
- На Yandex Cloud миграции запускаются отдельным job'ом: образ рантайма не содержит
  Prisma CLI.
- `directUrl` в `datasource` обязателен: миграции должны идти на primary (5432),
  а не через pooler.

## Демо-данные

`prisma/seed.ts` (`npm run db:seed`): пользователи `parent@example.com` / `child@example.com`
(пароль из `SEED_PASSWORD`), портфель «Основной», активы SBER (stock), ОФЗ (bond),
вклад (deposit), оценки и денежные потоки. Id активам заданы явно
(`seed-asset-sber` и т.п.), поэтому seed идемпотентен (upsert).

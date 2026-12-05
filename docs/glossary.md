# Глоссарий

Термины в том значении, в котором они используются в коде и документации.

| Термин | Значение | Где в коде |
|---|---|---|
| **Актив** (Asset) | любая учитываемая позиция: бумага, вклад, недвижимость, крипта, заём… | `prisma/schema.prisma`, модель `Asset` |
| **Портфель** (Portfolio) | контейнер активов одного владельца с базовой валютой; у пользователя их может быть несколько | модель `Portfolio` |
| **Оценка** (Valuation) | снимок стоимости позиции на дату: `value` (вся позиция) и опционально `price` (за единицу) | модель `Valuation` |
| **Текущая цена / стоимость** | последняя `Valuation` по `date desc, createdAt desc`; **не** поле актива | `latestValuationsByAsset` |
| **Себестоимость** (cost basis) | сколько вложено; сейчас — `metadata.costBasis` либо первая `Valuation`. Настоящая появится с `Transaction` | `costBasisFromMetadata`, `firstValuationsByAsset` |
| **Денежный поток** (Cashflow) | движение денег по активу: дивиденд, купон, аренда, процент, пополнение, вывод, комиссия | модель `Cashflow` |
| **Дивиденд** | выплата части прибыли по акции (тип `dividend`) | `CashflowType` |
| **Купон** | процентная выплата по облигации (тип `coupon`) | `CashflowType` |
| **Амортизация** (в контексте облигаций) | частичное погашение номинала (тип `amortization`), не путать с бухгалтерской | `CashflowType` |
| **Повторяемость** (recurrence) | рецепт повтора выплаты (`monthly`, `quarterly`, `annual`…); сами строки создаются отдельно | `CashflowRecurrence` |
| **Получено / запланировано** | суммы по статусам `received`+`partially_received` против `planned`+`expected` | `incomeByAsset` |
| **Нереализованный P&L** | `currentValue − costBasis`, «бумажная» прибыль/убыток | `unrealizedPnl` |
| **Доходность (полная)** | `(currentValue + полученный доход − себестоимость) / себестоимость × 100` | `totalReturnPct` |
| **Закрытие позиции** | `status = closed` + `closedAt`; история оценок и выплат сохраняется | `closeAsset`, `PATCH /api/assets/{id}` |
| **Детский режим** | контур `/child` для роли `child`: учебные цели без доступа к реальным деньгам | `assertChildAccess`, `app/(child)` |
| **Привязка ребёнка** | связь `User.parentId` у пользователя с `role = child` | модель `User` |
| **Подключение брокера** (BrokerConnection) | запись о доступе к счёту брокера: шифртекст токенов, статус, даты синхронизации | модель `BrokerConnection` |
| **Шифртекст** | токен, зашифрованный AES-256-GCM: `v1.<iv>.<tag>.<ciphertext>` (base64url) | `lib/encryption.ts` |
| **Presigned URL** | подписанная ссылка на объект в Object Storage с ограниченным сроком жизни | `lib/storage.ts` |
| **Метаданные актива** | `jsonb`-поле для брокерских и специфических атрибутов (`isin`, `couponRate`, `costBasis`) | `Asset.metadata` |
| **Standalone** | режим сборки Next.js, когда рантайму нужен только `server.js` и трассированные зависимости | `next.config.mjs`, `Dockerfile` |
| **Pooler** | пул соединений YC Managed PostgreSQL (порт 6432) против прямого подключения к primary (5432) | `.env.example`, `directUrl` |
| **Seed** | идемпотентные демо-данные для локальной разработки | `prisma/seed.ts` |
| **Идемпотентный импорт** | повторная загрузка того же отчёта не создаёт дубликатов благодаря `@@unique([assetId, date, source])` | `POST /api/assets/{id}/valuations` |
| **IDOR** | атака подстановкой чужого id; у нас закрыта проверками `assert*Access` (403) | `lib/access.ts` |
| **Конверт ответа** | единая форма `{ data }` для успеха и `{ error: { code, message } }` для ошибки | `lib/api.ts` |

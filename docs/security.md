# Безопасность и роли

Документ описывает, как в трекере устроены аутентификация, авторизация,
хранение брокерских токенов, согласие клиента и журнал доступа. Он же —
чек-лист для ревью перед выкладкой.

## Границы доверия

```
браузер  ──cookie сессии──►  Next.js (server)  ──HTTPS──►  API брокера
   │                              │
   │                              ├──► PostgreSQL (Prisma, без raw SQL)
   └──ничего не знает о токенах───┴──► Object Storage (отчёты брокеров)
```

Три правила, из которых выводится всё остальное:

1. **Токен брокера не покидает сервер.** На клиент уходят только «безопасные»
   поля подключения: `id`, `broker`, `externalAccountId` (замаскированный),
   `status`, даты. Само поле `encryptedToken` никогда не попадает в `select`.
2. **Клиент не является источником прав.** Роль берётся из сессии, но
   сверяется с БД на каждом запросе; объект проверяется на принадлежность
   (`lib/access.ts`), а не «доверяется» идентификатору из тела запроса.
3. **Любое действие с чужими деньгами или токенами оставляет след** в
   `audit_log` — с пользователем, IP и временем.

## Аутентификация: NextAuth (Auth.js v4)

Реализация — `lib/auth.ts`. Стратегия сессии — **JWT** (credential-провайдер
не работает с database-сессиями), адаптер Prisma нужен для Google-аккаунтов.

### Провайдеры

| Провайдер | Когда доступен | Особенности |
| --- | --- | --- |
| Credentials (email + пароль) | всегда | `bcrypt.compare`, Zod-валидация, ребёнок без `parentId` не пускается |
| Google | если заданы `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET` | `allowDangerousEmailAccountLinking: false` — нельзя «склеить» аккаунты по email |

### Колбэки для ролей

```ts
// lib/auth.ts (сокращено)
callbacks: {
  async jwt({ token, user, trigger }) {
    // Первый вход или session.update() — роль и parentId читаются из БД,
    // а не приходят от клиента.
    if (user?.id || trigger === 'update') {
      const id = user?.id ?? token.sub;
      const dbUser = await prisma.user.findUnique({
        where: { id },
        select: { role: true, parentId: true },
      });
      if (dbUser) {
        token.uid = id;
        token.role = dbUser.role;      // 'parent' | 'child' | 'admin'
        token.parentId = dbUser.parentId;
      }
    }
    return token;
  },

  async session({ session, token }) {
    // В session.user кладём только идентичность и роль — никаких сумм.
    session.user.id = token.uid ?? token.sub ?? '';
    session.user.role = token.role ?? 'parent';
    session.user.parentId = token.parentId ?? null;
    return session;
  },

  // Открытый редирект закрыт: только свои пути и свой origin.
  async redirect({ url, baseUrl }) {
    if (url.startsWith('/')) return `${baseUrl}${url}`;
    if (new URL(url).origin === baseUrl) return url;
    return baseUrl;
  },
},
```

Типы расширения сессии — `types/next-auth.d.ts` (`Session.user.id | role | parentId`).

### Ревалидация сессии (важно)

JWT живёт 7 дней, а роль может измениться раньше. Поэтому `getSessionUser()`
(`lib/rbac.ts`) **каждый раз** читает пользователя из БД и возвращает `null`,
если:

- пользователя больше нет;
- роль в БД не совпадает с ролью в токене (админ понизил права, ребёнка
  перевели в родители);
- `role = 'child'`, но `parentId` пуст (родитель отвязал ребёнка — доступ
  прекращается сразу, а не через неделю).

Цена — один запрос `findUnique` по первичному ключу на запрос; это дешевле,
чем риск «вечных» прав в украденном токене.

### Кто куда попадает

| Маршрут | Требование | Иначе |
| --- | --- | --- |
| `/dashboard/**`, `/asset/**` | сессия + роль `parent`/`admin` | ребёнок → `/child`, гость → `/login?callbackUrl=…` |
| `/child/**` | сессия + роль `child` или `parent` с ребёнком | `admin` → `/dashboard`, гость → `/login` |
| `/admin/**` | сессия + `admin` | `ROLE_HOME` роли |
| `/api/**` | сессия + проверка в хендлере | `401`/`403` JSON, **без редиректа** |

Логика страниц — `middleware.ts` (Edge, без Prisma: `getToken` из
`next-auth/jwt`), логика данных — второй слой в `lib/access.ts`. Дублирование
намеренное: middleware отсекает навигацию, хендлеры не полагаются на него.

## Детский аккаунт

- Отдельный `User` с `role = 'child'` и обязательным `parentId` (см.
  `docs/data-model.md`). Создаётся родителем: `POST /api/child-accounts`
  (пароль хешируется `bcrypt`, cost 10), ребёнок входит сам своим email/паролем.
- Отвязка (`DELETE /api/child-accounts?id=…`) не удаляет пользователя, а
  обнуляет `parentId`: история обучения сохраняется, вход закрывается (см.
  ревалидацию выше).
- Ребёнок **не видит реальные суммы родителя**: middleware уводит его из
  `/dashboard`, а `assertPortfolioAccess` / `assertAssetAccess` /
  `assertCashflowAccess` первым делом бросают `403` для роли `child`
  (`assertNotChild` в `lib/access.ts`). Портфелей у ребёнка нет, поэтому даже
  прямой `fetch` к `/api/assets` вернёт отказ, а не данные.
- Прогресс обучения хранится отдельно (`ChildProgress`) и виден родителю:
  `GET /api/child-accounts` отдаёт `progress { lessons, stars, lastActivityAt }`.

## Шифрование токенов брокеров

`lib/encryption.ts`, AES-256-GCM. Ключ — 32 байта (`base64` или 64 hex) в
`BROKER_ENCRYPTION_KEY`.

```
v1.<iv base64url>.<tag base64url>.<ciphertext base64url>
 │   12 байт GCM   16 байт GCM      произвольная длина
 └─ версия формата: позволяет менять схему и ключи без миграции данных
```

```ts
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/encryption';

// 1. При подключении брокера (сервер, POST /api/brokers):
const encryptedToken = encryptSecret(tokenFromForm);   // случайный IV на каждый вызов
await prisma.brokerConnection.create({
  data: { userId, broker, encryptedToken, encryptedRefreshToken: refresh ? encryptSecret(refresh) : null },
});

// 2. Только в момент запроса к API брокера (lib/brokers/connections.ts):
const secret = decryptSecret(connection.encryptedToken);  // никогда не возвращается наружу
const adapter = createTinkoffAdapter({ credentials: { token: secret, accountId } });

// 3. Для интерфейса — маска, не шифротекст и не открытый токен:
maskSecret('t.5f4dcc3b5aa765d61d8327deb882cf99') // → '…cf99'
```

Почему так:

- **GCM, а не CBC** — аутентификация шифротекста: подмена байтов в БД даёт
  ошибку расшифровки, а не «тихо другие данные».
- **Случайный IV на каждое шифрование** — два одинаковых токена дают разные
  шифротексты (нельзя сравнить записи между собой).
- **Ключ не в репозитории**: в проде он лежит в секрете Yandex Cloud Lockbox и
  подставляется в окружение контейнера; в `.env.example` — только placeholder.
  В коде ключ читается через `lib/env.ts` (Zod валидирует длину при старте).
- **Расшифровка — точечно**: только `credentialsFromConnection()` перед вызовом
  брокера. Ни один `select` не тащит `encryptedToken` в страницы.

### Ротация ключа

1. Сгенерировать новый ключ: `openssl rand -base64 32`.
2. Записать новый в `BROKER_ENCRYPTION_KEY`, старый — в
   `BROKER_ENCRYPTION_KEY_PREVIOUS`, перезапустить приложение.
3. Пере-зашифровать записи (скрипт-обход `brokerConnection`: прочитать текущим,
   записать новым ключом). После этого `_PREVIOUS` можно удалить.

Пока `_PREVIOUS` задан, `decryptSecret()` пробует текущий ключ, затем
предыдущий. `encryptSecret()` всегда пишет текущим.

## Согласие клиента и журнал `audit_log`

Перед передачей токена или отчёта пользователь отмечает чек-бокс, а сервер
проверяет это полем `consent: true` (Zod `z.literal(true)` — «нет» тоже
валидно и обрабатывается как `422`, а не как согласие по умолчанию).

| Событие | Когда пишется | Что попадает в `metadata` |
| --- | --- | --- |
| `broker_token_shared` | подключение брокера с токеном | маска счёта, есть ли refresh-токен |
| `broker_report_shared` | импорт CSV/Excel | формат, размер, сколько строк принято/отклонено |
| `child_account_created` | родитель создал ребёнка | `childId`, email ребёнка |
| `child_account_unlinked` | родитель отвязал ребёнка | `childId` |
| `child_progress_recorded` | ребёнок прошёл урок/квиз | `lessonId`, звёзды |
| `rate_limit_exceeded` | исчерпан лимит на брокеров/импорт | scope, limit, `resetAt` |

Схема таблицы:

```prisma
model AuditLog {
  id           String      @id @default(cuid())
  userId       String?     @map("user_id")        // SET NULL: история переживает удаление
  actorRole    UserRole    @map("actor_role")
  action       AuditAction
  broker       Broker?
  connectionId String?
  ip           String?                            // 64 символа, из x-forwarded-for
  userAgent    String?     @map("user_agent")
  metadata     Json?       @db.JsonB              // только безопасные поля
  createdAt    DateTime    @default(now()) @map("created_at")

  user User? @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@index([userId, createdAt(sort: Desc)])
  @@index([action, createdAt(sort: Desc)])
  @@map("audit_log")
}
```

Запись идёт через `writeAuditLog()` (`lib/security/audit.ts`), которая
**никогда не бросает**: сбой журнала не должен ломать подключение брокера. При
ошибке в лог сервера уходит только `safeError(error)` — без `meta` Prisma (там
могут быть значения полей, то есть тот же токен).

## Rate limiting

Два независимых уровня:

| Уровень | Где | Ключ | Лимит | Зачем |
| --- | --- | --- | --- | --- |
| Грубый | `middleware.ts` (Edge) | IP | 60/мин на `/api/brokers`, 30/мин на `/api/import` | отсечь перебор токенов до обращения к БД |
| Точный | `enforceRateLimit()` в хендлере | `userId` | **10/мин** на `/api/brokers/*` и `/api/import/*` | честный лимит «на пользователя» |

```ts
// lib/security/guards.ts — вызывается первой строкой хендлера
export async function enforceRateLimit(request: Request, scope: RateLimitScope, actor: {id; role}) {
  const decision = consumeRateLimit(scope, actor.id);           // фиксированное окно 60 c
  if (decision.allowed) return decision;
  await auditRequest(request, { userId: actor.id, actorRole: actor.role,
    action: 'rate_limit_exceeded', metadata: { scope, limit: decision.limit } });
  throw new ApiError(429, 'rate_limit',
    `Слишком много запросов. Разрешено ${decision.limit} в минуту, повторите через ${decision.retryAfterSec} с.`,
    { scope, limit: decision.limit, retryAfterSec: decision.retryAfterSec },
    { 'Retry-After': String(decision.retryAfterSec), 'X-RateLimit-Limit': ..., 'X-RateLimit-Remaining': '0' });
}
```

Ответ `429` отдаёт JSON-конверт `{"error": {"code": "rate_limit", …}}` и
заголовки `Retry-After` / `X-RateLimit-*`. Клиенты (`ImportWizard`,
`BrokerConnections`) показывают текст ошибки как есть.

Ограничение реализации: счётчики живут в памяти процесса
(`lib/security/rate-limit.ts`). На одной VM это точный лимит; при нескольких
инстансах нужно общее хранилище (Redis / Yandex Managed Redis) — задача
зафиксирована в `docs/roadmap.md`.

## Валидация входа

- **Zod на границе** (`lib/validation.ts`): каждая форма/JSON-тело парсится
  схемой до обращения к БД; ошибка → `422 validation_error` с перечнем полей.
- **Prisma для запросов**: параметризация из коробки, `contains`/`startsWith`
  без склейки строк. Единственный `$queryRaw` — `SELECT 1` в `/api/health`
  (проверка живости БД), без пользовательских данных.
- **Файлы отчётов**: лимит 10 МБ проверяется и в браузере, и на сервере
  (`assertSize`), невалидные строки не роняют импорт — возвращаются списком с
  номером строки.
- Ошибки наружу не раскрывают внутренности: `route()` отдаёт типизированный
  конверт, `safeError()` оставляет от исключения только имя и сообщение.

## Логи и редакция

`lib/security/redact.ts`:

- `redactValue()` — глубоко маскирует поля с именами `token|secret|password|
  authorization|cookie|session|api_key|private_key|refresh`, маскирует
  `account|iban|email|phone|login`, обрезает строки до 300 символов и глубину
  до 6;
- `redactText()` — вычищает `?token=…`, `Bearer …`, `token=…` из текста;
- `safeError()` — `{ name, message, code }` без стека и без `meta`.

Правило для кода: `console.error` получает **только** `safeError(error)` или
объект, прошедший `redactValue`. Полные номера счетов в логи не пишутся —
только маска (`•••• 7890`).

## Non-Goals этой версии

Осознанно **не** делаем:

- торговлю из приложения (заявки на биржу) — трекер только читает данные;
- социальные функции (ленты, комментарии, публичные портфели);
- налоговый учёт за пределами РФ (ставки, вычеты, отчётность — вне скоупа);
- хранение токенов брокеров на клиенте (localStorage, cookie, IndexedDB) —
  токен живёт только в зашифрованном виде в PostgreSQL;
- 2FA, SSO и корпоративные роли — до появления тарифа «Команда».

## Чек-лист безопасности

Перед выкладкой в прод:

- [x] `BROKER_ENCRYPTION_KEY` задан и валиден (32 байта), не в git; в проде — Lockbox
- [x] Ротация ключа поддержана (`BROKER_ENCRYPTION_KEY_PREVIOUS`)
- [x] `encryptedToken` не попадает в `select` ни одной страницы/API-ответа
- [x] Расшифровка только в `credentialsFromConnection()` перед вызовом брокера
- [x] Ребёнок получает `403` на портфель/актив/выплаты родителя (`assertNotChild`)
- [x] Сессия сверяется с БД: роль и `parentId` перепроверяются на каждом запросе
- [x] `session.maxAge` = 7 дней, `updateAge` = 1 день; JWT подписан `NEXTAUTH_SECRET`
- [x] Чек-бокс согласия обязателен: `consent: z.literal(true)` в Zod
- [x] События согласия/подключений пишутся в `audit_log` с IP и user-agent
- [x] `audit_log` обезличен: маска счёта, никаких токенов в `metadata`
- [x] Rate limit 10/мин на пользователя для `/api/brokers/*` и `/api/import/*`
- [x] Грубый лимит по IP в Edge-middleware (защита до БД)
- [x] Ответ `429` содержит `Retry-After` и `X-RateLimit-*`
- [x] Все API-тела валидируются Zod; нет raw SQL с пользовательскими данными
- [x] `console.error` не печатает объекты исключений целиком (`safeError`)
- [x] Заголовки: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`
- [x] Открытый редирект закрыт (`redirect` callback), `callbackUrl` только свой
- [x] Импорт: лимит файла 10 МБ и на клиенте, и на сервере; ошибки построчно
- [ ] `DATABASE_URL` в проде — через пулер с `sslmode=require` (проверить при выкладке)
- [ ] Nginx: HSTS и `Access-Control-Allow-Origin` только свой домен (см. `docs/deployment.md`)
- [ ] Резервная копия `audit_log` вместе с БД (RPO 24 ч)

## Реакция на инцидент

1. Ротация `NEXTAUTH_SECRET` — все сессии становятся недействительными.
2. Ротация `BROKER_ENCRYPTION_KEY` (см. выше) — все токены пере-шифровываются.
3. Отзыв подключений: `BrokerConnection.status = 'revoked'`, адаптер перестаёт
   делает запросы; событие `broker_connection_revoked` в `audit_log`.
4. Разбор по журналу: `audit_log` фильтруется по `userId` и `action`
   (`@@index([userId, createdAt])`, `@@index([action, createdAt])`).

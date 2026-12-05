# Тарифы и платежи

Что здесь: как устроены Free/Pro, где проверяются лимиты, как проходит платёж
через ЮKassa, что делает вебхук, как работает автопродление и grace period.

Принцип, из которого выросла вся схема: **тариф — это не флаг, который ставит
клиент**. Pro включается только сервером после подтверждённого платежа. Если бы
UI или ответ роута могли выставить `plan = pro`, лимиты существовали бы лишь
для честных пользователей.

---

## 1. Тарифы и лимиты

| Возможность | Free | Pro |
| --- | --- | --- |
| Портфелей | 1 | 5 |
| Активов в аккаунте | 20 | без лимита |
| Подключений брокеров | 1 | без лимита |
| Календарь дивидендов | базовый | с прогнозом |
| Все API-брокеры | нет | да |
| Сравнение с индексами (IMOEX / S&P 500) | нет | да |
| Курсы для ребёнка | вводный («Что такое акция») | все четыре |
| Демо-сделки ребёнка | 3 | без лимита |
| Цена | 0 ₽ | 299 ₽/мес или 2990 ₽/год |

Числа живут в одном месте — `lib/plans.ts` (`PLAN_LIMITS`, `PLAN_PRICES`).
Тексты отказов — там же (`limitMessage`), поэтому API и UI не могут разойтись в
формулировке.

### Где стоят проверки

| Что создаётся | Где проверка | Почему именно там |
| --- | --- | --- |
| Портфель | `POST /api/portfolios` | внутри `prisma.$transaction`, иначе два одновременных запроса оба увидят «0 из 1» |
| Актив | `POST /api/assets` | после `assertPortfolioAccess` (сначала доступ к портфелю, потом лимит) |
| Подключение брокера | `POST /api/brokers` | до записи токена: неудачная попытка не должна «съедать» лимит |

Ответ при превышении — **403** с машинным кодом, а не текстом ошибки:

```json
{
  "error": {
    "code": "LIMIT_EXCEEDED",
    "message": "На тарифе «Бесплатный» можно вести 1 портфель. Оформите Pro, чтобы добавить ещё.",
    "details": {
      "limitKey": "portfolios",
      "limit": 1,
      "used": 1,
      "plan": "free",
      "upgradeUrl": "/dashboard/settings#tariff"
    }
  }
}
```

Edge-middleware лимиты **не** проверяет: для подсчёта нужны данные из
PostgreSQL, а Prisma там недоступна. Middleware по-прежнему отвечает только за
авторизацию и роли.

### Детский режим и тариф родителя

`lib/child/profile.ts:planForChild(childId)` → `lib/subscriptions.planForChildAccount()`
читает тариф родителя через ту же `getPlanState`, поэтому grace period ребёнок
видит так же, как родитель: пока Pro в grace — курсы открыты, после истечения —
снова вводный курс и 3 демо-сделки.

---

## 2. Модель данных

```
User 1 ──── 0..1 Subscription          (subscriptions.user_id уникален)
  │              │
  │              └── Payment (renewal)   history of charges
  └── Payment[]  (первый платёж может быть ещё без Subscription: она создаётся
                  только после succeeded)
```

- `Subscription` — одна на пользователя. `status`: `active` (Pro идёт),
  `past_due` (автоплатёж не прошёл, идёт grace), `canceled` (продление отключено,
  Pro доживает период), `expired` (период закончился, Pro снят).
- `Payment` — журнал попыток. `status`: `pending` (создан, ждём ЮKassa),
  `succeeded`, `canceled`. `providerPaymentId` уникален: по нему вебхук находит
  нашу запись, не полагаясь на порядок сообщений.
- `paymentMethodId` хранит **идентификатор способа оплаты ЮKassa**, а не карту:
  ни номер, ни срок действия, ни CVV мы не видим и не храним.
- `methodTitle` — маскированный текст вида «Visa 4242» для истории платежей.

`Subscription.periodEnd` — единственный источник правды о том, до какого
момента Pro оплачен. `graceUntil` = `periodEnd + 3 дня`, пересчитывается при
каждой успешной оплате.

---

## 3. Sequence diagram: первая оплата

```
Браузер            Next.js (API)              Prisma/PG            ЮKassa
   │                    │                        │                  │
   │ POST /api/payments/checkout {interval}      │                  │
   ├───────────────────►│                        │                  │
   │                    │ requireRole(parent)    │                  │
   │                    │ enforceRateLimit(payments 5/мин)           │
   │                    │ INSERT Payment(pending)│                  │
   │                    ├───────────────────────►│                  │
   │                    │ POST /v3/payments      │                  │
   │                    │ Authorization: Basic shopId:secret         │
   │                    │ Idempotence-Key: <payment.id>              │
   │                    │ save_payment_method: true                  │
   │                    ├────────────────────────┼─────────────────►│
   │                    │◄───────────────────────┼──────────────────┤
   │                    │ {id, confirmation_url} │  status: pending │
   │                    │ UPDATE Payment SET provider_payment_id     │
   │                    ├───────────────────────►│                  │
   │◄───────────────────┤ 201 {confirmationUrl}  │                  │
   │ window.location    │                        │                  │
   ├────────────────────┼────────────────────────┼─────────────────►│ страница оплаты
   │                    │                        │                  │
   │             (пользователь платит картой)    │                  │
   │                    │                        │                  │
   │                    │◄──── POST /api/payments/webhook ───────────┤ payment.succeeded
   │                    │   {event, object:{id}} │                  │  (тело НЕ доверяем)
   │                    │ GET /v3/payments/{id}  │                  │
   │                    ├────────────────────────┼─────────────────►│
   │                    │◄───────────────────────┼──────────────────┤ status: succeeded
   │                    │ BEGIN                  │                  │
   │                    │ UPDATE Payment(succeeded, paid_at)         │
   │                    │ UPSERT Subscription(active, period_end)    │
   │                    │ UPDATE User SET plan='pro'                 │
   │                    │ COMMIT                 │                  │
   │                    ├───────────────────────►│                  │
   │                    │ 200 {ok:true}          │                  │
   │                    ├────────────────────────┼─────────────────►│
   │◄───────────────────┤ redirect return_url    │                  │
   │  экран «Pro активен»                        │                  │
```

Ключевые решения:

1. `Idempotence-Key = payment.id`. Повторное нажатие «Оплатить» после таймаута
   вернёт тот же платёж, а не второй.
2. **Тело вебхука не доверяем**: берём только `object.id`, остальное читаем из
   API. Подделанный запрос не включит Pro.
3. Вебхук всегда отвечает 200, если обработал событие (иначе ЮKassa будет
   повторять доставку и заблокирует очередь). 503 — только когда провайдер
   недоступен, тогда повтор полезен.
4. Применение идемпотентно: повторный `payment.succeeded` видит
   `status = succeeded` в нашей базе и не продлевает период второй раз.

---

## 4. Вебхук

`POST /api/payments/webhook` — публичный (без сессии), но бесполезный без
настоящего платежа в магазине.

| Событие | Что делаем |
| --- | --- |
| `payment.succeeded` | `Payment → succeeded`, период продлевается, `User.plan = pro` |
| `payment.canceled` | `Payment → canceled`, `failure_reason` из `cancellation_details`, Pro не включается |
| `refund.*`, прочее | подтверждаем получение и игнорируем |

Настройка: ЮKassa → Интеграция → HTTP-уведомления → URL
`https://<домен>/api/payments/webhook`, события `payment.succeeded` и
`payment.canceled`.

Локально удобно ловить через туннель (`ngrok http 3000`) — ЮKassa не доставит
уведомление на `localhost`.

---

## 5. Автопродление (recurring)

ЮKassa не списывает деньги сама: она лишь хранит способ оплаты
(`payment_method_id`). Повторные списания инициируем мы — `POST
/api/payments/recurring` по расписанию раз в час.

```
cron (VM) → curl -X POST https://<домен>/api/payments/recurring \
              -H "x-cron-secret: $PAYMENTS_CRON_SECRET"
           → runBillingTick():
              1. активные подписки с period_end <= now и сохранённым способом
                 → POST /v3/payments с payment_method_id
                 → succeeded: продлить период, Payment(succeeded)
                 → ошибка:   Payment(canceled) + Subscription(past_due)
                             + журнал payment_failed + уведомление
              2. past_due c grace_until <= now      → expired (Pro снят)
              3. canceled c period_end <= now       → expired
```

Секрет сравнивается `timingSafeEqual`, без него роут отвечает 503 — забытая
переменная не должна открывать «бесплатное автопродление всем».

Уведомление о неудачном автоплатеже на MVP пишется в журнал аудита и stderr
(`[billing] автоплатёж не прошёл`). Подключение e-mail/SMS — отдельная задача:
точка вставки помечена комментарием в `lib/payments/service.ts:failRenewal`.

### Grace period

Неудачный автоплатёж **не снимает Pro сразу**: `markPastDue` ставит
`status = past_due`, доступ остаётся до `graceUntil` (3 дня). В UI это
отдельное состояние `grace` с жёлтой плашкой «оплата не прошла», а не «тариф
закончился».

Правила состояний (`resolvePlanState`, покрыто тестами в `tests/billing.test.ts`):

| Условие | plan | state |
| --- | --- | --- |
| подписки нет, ручной Pro | pro | active |
| подписки нет | free | free |
| `active`, период идёт | pro | active |
| `canceled`, период идёт | pro | canceled |
| `past_due`, grace идёт | pro | grace |
| `expired` | free | expired |
| `canceled`/`past_due`, всё истекло | free | expired |

---

## 6. Отмена и возобновление

`POST /api/payments/subscription` с `{"action":"cancel"}` — не снимает Pro, а
выключает автопродление: пользователь уже заплатил за период. `{"action":"resume"}`
возвращает `active`. Оба действия пишутся в журнал (`subscription_canceled`,
`subscription_resumed`).

---

## 7. Переменные окружения

```bash
YOOKASSA_SHOP_ID=            # shopId магазина
YOOKASSA_SECRET=             # секретный ключ; только на сервере
PAYMENTS_CRON_SECRET=        # openssl rand -hex 24
```

- **staging** — тестовый магазин ЮKassa (карта `5555 5555 5555 4477`, любой
  срок из будущего, любой CVC). Прод-ключи на staging не кладём.
- **production** — боевой магазин, ключи в Yandex Lockbox → `.env` на VM.
- Ключей нет → `yookassaConfigured()` = false, роут оплаты отвечает 503
  `payments_not_configured`, UI показывает «Оплата скоро появится», тариф
  остаётся бесплатным. Это нормальное состояние локальной разработки.

---

## 8. Безопасность

- Номер карты не проходит через наш сервер: пользователь платит на странице
  ЮKassa, мы получаем только `payment_method.id` и маскированный `title`.
- Секретный ключ не логируется; ошибки провайдера попадают в ответ машинным
  кодом (`invalid_request`, `card_declined`…), без тела запроса.
- Рейт-лимит 5 попыток в минуту на создание платежа (`scope: payments`).
- Вебхук не требует сессии, но и не доверяет телу: без реального платежа
  статус не меняется.
- Все денежные события — в `audit_log` (`payment_started`, `payment_succeeded`,
  `payment_failed`, `subscription_canceled`, `subscription_resumed`,
  `subscription_expired`).

---

## 9. Проверки

```bash
npm test          # 76 тестов, включая tests/billing.test.ts
npm run typecheck
```

Тесты покрывают календарную арифметику периодов (включая 31 января + месяц и
29 февраля в високосный год), все состояния `resolvePlanState`, границы лимитов
и формулировки отказов. Платежи к ЮKassa в тестах не ходят: `fetch` там не
вызывается, проверяется только наша логика.

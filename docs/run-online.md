# Как посмотреть приложение живьём

Витрина на GitHub Pages показывает **скриншоты**, потому что Pages умеет отдавать
только статические файлы. Приложению нужен Node.js (SSR, server actions, API
роуты), PostgreSQL и cookie-сессии — этого на Pages нет. Ниже три способа увидеть
настоящий сайт: от «нажать одну кнопку» до «как в проде».

## 1. GitHub Codespaces — 2 минуты, ничего не ставить

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/xeontwo15-netizen/invest_portfolio)

Что произойдёт:

1. GitHub поднимет контейнер по `.devcontainer/` (Node 20 + PostgreSQL 16).
2. `postCreateCommand` поставит зависимости, применит схему и зальёт seed.
3. `postStartCommand` запустит `npm run dev` — браузер откроется сам на порту 3000.

Если браузер не открылся: панель **Ports** → порт `3000` → *Open in Browser*.
Чтобы ссылку можно было отдать коллеге, у порта 3000 выберите видимость
**Public** (в `devcontainer.json` она уже выставлена).

Учётки из seed:

| Кто | Email | Пароль |
| --- | --- | --- |
| Родитель | `parent@example.com` | `Password123!` |
| Ребёнок | `child@example.com` | `Password123!` |

Ограничения: free-тариф Codespaces даёт 60 часов в месяц и останавливает
контейнер после простоя; данные в PostgreSQL живут в volume контейнера.

## 2. Локально в Docker

```bash
git clone https://github.com/xeontwo15-netizen/invest_portfolio.git
cd invest_portfolio
docker compose -f .devcontainer/docker-compose.yml up -d db
npm ci
npx prisma db push          # схема; migrate deploy требует починки (см. roadmap)
npm run db:seed
npm run dev                 # http://localhost:3000
```

`db push` вместо `migrate deploy` — осознанно: миграции в `prisma/migrations`
писались вручную и на чистой базе падают, а для стенда нужна рабочая схема.

## 3. Yandex Cloud — как в проде

Полная инструкция: [`deployment.md`](deployment.md). Коротко — Compute VM +
Docker + Managed PostgreSQL + Object Storage, образ из GHCR, секреты из Lockbox,
nginx перед приложением. Это единственный вариант с постоянным доменом и
реальными пользователями.

> Почему нельзя просто нажать «Deploy» на Pages/Vercel без базы: Prisma нужен
> живой PostgreSQL с миграциями, а Next.js требует Node-рантайм. Vercel подойдёт,
> если подключить managed PostgreSQL (Neon/Supabase), но это уже не стек из ТЗ —
> в проекте утверждён Yandex Cloud Managed PostgreSQL.

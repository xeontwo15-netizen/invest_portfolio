# Миграции Prisma

Каталог создаётся автоматически командой:

```bash
npx prisma migrate dev --name init
```

В репозиторий коммитятся и `migration.sql`, и `migrations/migration_lock.toml`.
На сервере применяются только через `prisma migrate deploy` (CI-job или
отдельный контейнер-мигратор), не из runtime-образа приложения.

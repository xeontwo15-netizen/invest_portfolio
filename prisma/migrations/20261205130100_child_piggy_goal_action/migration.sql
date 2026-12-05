-- Новые события аудита детского режима.
--
-- Отдельная миграция, потому что PostgreSQL не позволяет использовать новое
-- значение enum в той же транзакции, где оно добавлено.

ALTER TYPE "AuditAction" ADD VALUE 'child_piggy_goal_set';
ALTER TYPE "AuditAction" ADD VALUE 'child_profile_updated';

import { jsonError, jsonOk, route } from '@/lib/api';
import { COLUMN_ROLES, MAX_ROW_ERRORS, MAX_REPORT_BYTES, type ColumnMapping } from '@/lib/brokers/parsers/types';
import { parseReport } from '@/lib/brokers/parsers';
import { BrokerError, brokerErrorStatus } from '@/lib/brokers/errors';
import { requireRole } from '@/lib/rbac';
import { enforceRateLimit } from '@/lib/security/guards';
import { columnMappingSchema, reportPreviewSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * POST /api/brokers/reports/preview — разбор отчёта брокера с предпросмотром.
 *
 * multipart/form-data:
 *   file     — CSV / Excel / HTML отчёт (до 10 МБ)
 *   broker   — необязательно: alor|tinkoff|finam|bcs|sber|vtb|alfa
 *   mapping  — необязательно: JSON { роли: "заголовок колонки" } из предпросмотра
 *
 * Зачем отдельный роут: пользователь должен увидеть, ЧТО будет импортировано,
 * и поправить маппинг колонок до записи в БД. Поэтому роут ничего не пишет —
 * только разбирает и возвращает нормализованные строки + ошибки построчно.
 *
 * Никакой записи на диск: файл читается в память (≤10 МБ) и умирает с запросом.
 * Это осознанно: во временные файлы на сервере попадают реальные портфели.
 */

const PREVIEW_ROWS = 20;

function parseJsonField(value: FormDataEntryValue | null): unknown {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new BrokerError('parse', 'Поле mapping должно быть валидным JSON', { retryable: false });
  }
}

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  await enforceRateLimit(req, 'imports', user);

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    return jsonError(415, 'unsupported_media_type', 'Нужен multipart/form-data с файлом отчёта в поле file');
  }

  const form = await req.formData();
  const file = form.get('file');

  if (!(file instanceof File)) {
    return jsonError(422, 'validation_error', 'Файл отчёта не передан (поле file)');
  }
  if (file.size === 0) {
    return jsonError(422, 'validation_error', 'Файл пустой');
  }
  if (file.size > MAX_REPORT_BYTES) {
    return jsonError(
      413,
      'payload_too_large',
      `Файл ${(file.size / 1024 / 1024).toFixed(1)} МБ больше лимита 10 МБ. Разбейте отчёт по периодам.`,
    );
  }

  // Валидируем служебные поля через общую zod-схему: broker и mapping.
  const options = reportPreviewSchema.parse({
    broker: form.get('broker') ?? undefined,
    mapping: parseJsonField(form.get('mapping')),
  });

  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    const result = parseReport({
      filename: file.name,
      mimeType: file.type || undefined,
      buffer,
      ...(options.broker ? { broker: options.broker } : {}),
      ...(options.mapping ? { mapping: options.mapping as ColumnMapping } : {}),
    });

    return jsonOk({
      broker: result.broker,
      format: result.format,
      file: { name: file.name, size: file.size },
      columns: result.columns,
      /** Автоматически распознанный маппинг — чтобы UI показал «как поняли». */
      detectedMapping: result.detectedMapping,
      /** Итоговый маппинг (с учётом правки пользователя) — его надо прислать повторно. */
      mapping: result.mapping,
      stats: result.stats,
      assets: result.assets.slice(0, PREVIEW_ROWS),
      cashflows: result.cashflows.slice(0, PREVIEW_ROWS),
      assetsTotal: result.assets.length,
      cashflowsTotal: result.cashflows.length,
      errors: result.errors.slice(0, MAX_ROW_ERRORS),
      errorsTruncated: result.errorsTruncated,
    });
  } catch (error) {
    if (error instanceof BrokerError) {
      return jsonError(brokerErrorStatus(error), error.code, error.message, error.details);
    }
    throw error;
  }
});

/**
 * Подсказка, какие колонки обязательны для каждого вида данных.
 * (Не экспортируем из route.ts: Next разрешает в файле роута только
 * обработчики и конфиг — иначе падает «Type 'X' satisfies the constraint».)
 */
const REQUIRED_ROLES = {
  assets: ['name|ticker|isin', 'quantity'],
  cashflows: ['date', 'amount'],
} as const;

export const GET = route(async () => {
  return jsonOk({
    requiredRoles: REQUIRED_ROLES,
    maxBytes: MAX_REPORT_BYTES,
    columnRoles: COLUMN_ROLES,
  });
});

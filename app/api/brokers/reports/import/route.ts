import { revalidateTag } from 'next/cache';
import { z } from 'zod';

import { jsonError, jsonOk, route } from '@/lib/api';
import { assertPortfolioAccess, resolveDefaultPortfolioId } from '@/lib/access';
import { BrokerError, brokerErrorStatus } from '@/lib/brokers/errors';
import { parseReport } from '@/lib/brokers/parsers';
import { MAX_ROW_ERRORS, MAX_REPORT_BYTES, type ColumnMapping } from '@/lib/brokers/parsers/types';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { enforceRateLimit } from '@/lib/security/guards';
import { safeError } from '@/lib/security/redact';
import { assetTypeSchema, cashflowTypeSchema, currencySchema, reportPreviewSchema } from '@/lib/validation';
import type { Broker } from '@prisma/client';

/**
 * POST /api/brokers/reports/import — записать разобранный отчёт в портфель.
 *
 * Сознательно отдельный роут от /preview: предпросмотр обязан быть дешёвым и
 * безопасным (ничего не пишет), запись — только после того, как пользователь
 * увидел маппинг и поправил его.
 *
 * Идемпотентность: повторная загрузка того же файла не должна удваивать
 * портфель. Поэтому:
 *  - актив ищется по (portfolioId, metadata.externalId) или по имени;
 *  - оценка — upsert по уникальному (assetId, date, source);
 *  - выплата — поиск по (assetId, type, dateExpected, amount).
 *
 * Ошибки отдельных строк не роняют импорт: валидные строки пишутся, битые
 * попадают в `errors` с номером строки — пользователь видит, что исправить.
 */

export const dynamic = 'force-dynamic';

const dateSchema = z.union([z.string().datetime({ offset: true }), z.string().date(), z.date()]);

function toDate(value: string): Date {
  const parsed = dateSchema.parse(value);
  if (parsed instanceof Date) return parsed;
  return new Date(parsed);
}

type RowIssue = { row: number; message: string };

export const POST = route(async (req: Request) => {
  const user = await requireRole(['parent', 'admin']);
  await enforceRateLimit(req, 'imports', user);

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    return jsonError(415, 'unsupported_media_type', 'Нужен multipart/form-data с файлом в поле file');
  }

  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return jsonError(422, 'validation_error', 'Файл не передан (поле file)');
  if (file.size === 0) return jsonError(422, 'validation_error', 'Файл пустой');
  if (file.size > MAX_REPORT_BYTES) {
    return jsonError(413, 'payload_too_large', `Файл больше 10 МБ — разбейте отчёт по периодам`);
  }

  // Согласие на обработку отчёта: браузер присылает строку 'true'.
  // Отдельная проверка (а не zod) — потому что поле живёт в multipart рядом с
  // файлом, и нам важно отказать ДО разбора и ДО записи в БД.
  if (form.get('consent') !== 'true') {
    return jsonError(
      422,
      'validation_error',
      'Подтвердите согласие на обработку отчёта брокера: без него данные не сохраняются',
      { field: 'consent' },
    );
  }

  const options = reportPreviewSchema.parse({
    broker: form.get('broker') ?? undefined,
    mapping: parseJsonField(form.get('mapping')),
  });

  // Портфель: явный из формы или портфель по умолчанию.
  const explicitPortfolioId = form.get('portfolioId');
  let portfolioId: string | null = null;
  if (typeof explicitPortfolioId === 'string' && explicitPortfolioId.trim() !== '') {
    const portfolio = await assertPortfolioAccess(user, explicitPortfolioId);
    portfolioId = portfolio.id;
  } else {
    portfolioId = await resolveDefaultPortfolioId(user.id);
  }
  if (!portfolioId) {
    return jsonError(409, 'no_portfolio', 'Сначала создайте портфель — импорту нужен получатель активов');
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  let parsed;
  try {
    parsed = parseReport({
      filename: file.name,
      mimeType: file.type || undefined,
      buffer,
      ...(options.broker ? { broker: options.broker } : {}),
      ...(options.mapping ? { mapping: options.mapping as ColumnMapping } : {}),
    });
  } catch (error) {
    if (error instanceof BrokerError) {
      return jsonError(brokerErrorStatus(error), error.code, error.message, error.details);
    }
    throw error;
  }

  const rowIssues: RowIssue[] = parsed.errors.map((issue) => ({ row: issue.row, message: issue.message }));
  const today = new Date();
  const valuationDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let createdAssets = 0;
  let updatedAssets = 0;
  let createdValuations = 0;
  let createdCashflows = 0;
  const skippedCashflows: RowIssue[] = [];

  try {
    // Активы: сначала справочник, затем оценки.
    for (const brokerAsset of parsed.assets) {
      const currency = currencySchema.safeParse(brokerAsset.currency);
      if (!currency.success) {
        rowIssues.push({ row: 0, message: `Актив «${brokerAsset.name}»: валюта ${brokerAsset.currency} не поддерживается` });
        continue;
      }
      const assetType = assetTypeSchema.safeParse(brokerAsset.type);
      const quantity = Number(brokerAsset.quantity);
      if (!Number.isFinite(quantity)) {
        rowIssues.push({ row: 0, message: `Актив «${brokerAsset.name}»: количество «${brokerAsset.quantity}» не число` });
        continue;
      }

      const externalId = String(brokerAsset.metadata.externalId ?? brokerAsset.externalId ?? brokerAsset.name);
      const existing = await prisma.asset.findFirst({
        where: {
          portfolioId,
          OR: [{ name: brokerAsset.name }, { metadata: { path: ['externalId'], equals: externalId } }],
        },
        select: { id: true, metadata: true },
      });

      const metadata = {
        ...(typeof existing?.metadata === 'object' && existing.metadata ? existing.metadata : {}),
        ...brokerAsset.metadata,
        externalId,
        importedFrom: parsed.broker,
        importedAt: today.toISOString(),
      };

      const asset = existing
        ? await prisma.asset.update({
            where: { id: existing.id },
            data: { quantity, currency: currency.data, metadata },
            select: { id: true },
          })
        : await prisma.asset.create({
            data: {
              portfolioId,
              name: brokerAsset.name,
              type: assetType.success ? assetType.data : 'other',
              subtype: brokerAsset.unit === 'pcs' ? null : brokerAsset.unit,
              currency: currency.data,
              quantity,
              unit: brokerAsset.unit,
              status: 'open',
              openedAt: valuationDate,
              metadata,
            },
            select: { id: true },
          });

      if (existing) updatedAssets += 1;
      else createdAssets += 1;

      const rawValue = brokerAsset.lastValue ?? brokerAsset.lastPrice;
      const value = rawValue === undefined ? null : Number(rawValue);
      if (value !== null && Number.isFinite(value) && value >= 0) {
        await prisma.valuation.upsert({
          where: { assetId_date_source: { assetId: asset.id, date: valuationDate, source: 'import' } },
          update: { value, currency: currency.data, price: brokerAsset.lastPrice ? Number(brokerAsset.lastPrice) : null },
          create: {
            assetId: asset.id,
            date: valuationDate,
            value,
            price: brokerAsset.lastPrice ? Number(brokerAsset.lastPrice) : null,
            currency: currency.data,
            source: 'import',
            commission: 0,
            exchangeCommission: 0,
          },
        });
        createdValuations += 1;
      }

      // Выплаты этого актива.
      for (const flow of parsed.cashflows.filter((item) => sameAsset(item.externalId, brokerAsset))) {
        const cashflowType = cashflowTypeSchema.safeParse(flow.type);
        const amount = Number(flow.amount);
        if (!cashflowType.success || !Number.isFinite(amount)) {
          skippedCashflows.push({ row: 0, message: `Выплата «${flow.externalId}»: неверный тип или сумма` });
          continue;
        }
        let dateExpected: Date;
        try {
          dateExpected = toDate(flow.dateExpected);
        } catch {
          skippedCashflows.push({ row: 0, message: `Выплата «${flow.externalId}»: дата «${flow.dateExpected}» не распознана` });
          continue;
        }

        const duplicate = await prisma.cashflow.findFirst({
          where: { assetId: asset.id, type: cashflowType.data, dateExpected, amount },
          select: { id: true },
        });
        if (duplicate) continue;

        await prisma.cashflow.create({
          data: {
            assetId: asset.id,
            type: cashflowType.data,
            amount,
            currency: currency.data,
            dateExpected,
            dateActual: flow.dateActual ? toDate(flow.dateActual) : null,
            status: flow.status === 'received' ? 'received' : 'planned',
            recurrence: 'none',
            note: flow.note ?? null,
          },
        });
        createdCashflows += 1;
      }
    }
  } catch (error) {
    // Частичный импорт не откатываем: активы пишутся идемпотентно, повтор
    // безопасен. Возвращаем то, что успело записаться, плюс причину.
    return jsonError(
      500,
      'import_failed',
      'Импорт прервался на середине. Часть данных уже записана — повторите загрузку, дублей не будет.',
      // Наружу — только тип ошибки без сообщения Prisma: в нём бывают значения полей.
      { stage: 'persist', kind: safeError(error).name },
    );
  }

  // Согласие получено и данные записаны — фиксируем в журнале. В метаданные
  // идёт только имя брокера и размер/имя файла: содержимое отчёта в лог не уходит.
  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'broker_report_shared',
    broker: parsed.broker as Broker,
    metadata: {
      format: parsed.format,
      bytes: file.size,
      rows: { assets: createdAssets + updatedAssets, cashflows: createdCashflows },
      source: 'report-import',
    },
  });

  // Сбрасываем кеш агрегатов, иначе главный экран покажет старые цифры.
  revalidateTag('dashboard');

  return jsonOk(
    {
      portfolioId,
      broker: parsed.broker,
      format: parsed.format,
      created: { assets: createdAssets, valuations: createdValuations, cashflows: createdCashflows },
      updated: { assets: updatedAssets },
      errors: rowIssues.slice(0, MAX_ROW_ERRORS),
      errorsTruncated: rowIssues.length > MAX_ROW_ERRORS || parsed.errorsTruncated,
      skippedCashflows: skippedCashflows.slice(0, MAX_ROW_ERRORS),
    },
    { status: 201 },
  );
});

function parseJsonField(value: FormDataEntryValue | null): unknown {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new BrokerError('parse', 'Поле mapping должно быть валидным JSON', { retryable: false });
  }
}

/**
 * Связь выплаты с активом.
 *
 * Парсер не знает id актива в БД, поэтому связывает по внешнему ключу строки:
 * тикер/ISIN/имя. Сравниваем по вхождению в любую сторону — в отчётах
 * встречается и «SBER», и «Сбербанк ао».
 */
function sameAsset(cashflowKey: string, asset: { externalId: string; ticker?: string; isin?: string; name: string }): boolean {
  const keys = [asset.externalId, asset.ticker, asset.isin, asset.name].filter(Boolean).map((value) => String(value).toLowerCase());
  const needle = cashflowKey.toLowerCase();
  return keys.some((key) => key === needle || key.includes(needle) || needle.includes(key));
}

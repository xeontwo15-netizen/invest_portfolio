import { jsonError, jsonOk, route } from '@/lib/api';
import { isConsentKey, recordConsent, CONSENT_LABELS } from '@/lib/consents';
import { LEGAL_DOCUMENTS, CONSENT_DOCUMENTS } from '@/lib/legal/documents';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/rbac';
import { consentRequestSchema } from '@/lib/validation';

/**
 * Согласия пользователя.
 *
 * GET — что и на какую редакцию человек подтвердил: экран «Мои согласия» в
 * настройках и доказательная выгрузка для юриста.
 * POST — фиксация согласия. Ребёнку нельзя: за него решает родитель.
 *
 * Согласие на обработку ПД и оферту фиксирует сам пользователь; родительское
 * согласие и согласие на подключение брокера пишут те роуты, где действие
 * совершается (детский аккаунт, подключение токена) — здесь общий случай.
 */

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireUser();

  const rows = await prisma.auditLog.findMany({
    where: { userId: user.id, action: 'consent_recorded' },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      consentType: true,
      documentVersion: true,
      subjectUserId: true,
      createdAt: true,
    },
  });

  return jsonOk({
    items: rows.map((row) => ({
      id: row.id,
      type: row.consentType,
      label: row.consentType ? CONSENT_LABELS[row.consentType] : null,
      document: row.consentType ? CONSENT_DOCUMENTS[row.consentType] : null,
      version: row.documentVersion,
      subjectUserId: row.subjectUserId,
      acceptedAt: row.createdAt,
    })),
    documents: LEGAL_DOCUMENTS.map((document) => ({
      slug: document.slug,
      title: document.title,
      version: document.version,
      effectiveDate: document.effectiveDate,
    })),
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (user.role === 'child') {
    return jsonError(403, 'forbidden_for_child', 'Согласия за ребёнка даёт родитель');
  }

  const body = consentRequestSchema.parse(await req.json());
  if (!isConsentKey(body.type)) {
    return jsonError(422, 'unknown_consent', 'Неизвестный тип согласия');
  }
  if (body.type === 'parental_child') {
    // Родительское согласие создаёт аккаунт — для этого есть /api/child-accounts.
    return jsonError(422, 'use_child_accounts', 'Родительское согласие фиксируется при создании детского аккаунта');
  }

  const accepted = await recordConsent(body.type, {
    request: req,
    user,
    metadata: { source: body.source ?? 'api' },
  });

  return jsonOk(
    { type: accepted.consent, version: accepted.version, document: CONSENT_DOCUMENTS[accepted.consent] },
    { status: 201 },
  );
});

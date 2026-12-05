import { jsonOk, route } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { assertChildAccess, requireUser } from '@/lib/rbac';
import { auditRequest } from '@/lib/security/audit';
import { ensureChildProfile, getChildProfile, planForChild, updateChildProfile } from '@/lib/child/profile';
import { childProfileSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/**
 * Профиль ребёнка (имя, возрастная группа, аватар, согласие родителя).
 *
 * GET   — свой профиль (child) или профиль ребёнка (parent/admin);
 * PATCH — правит только родитель: ребёнок не может «подтвердить» согласие
 *         за родителя, поэтому поле consent меняется лишь при роли parent/admin
 *         и только в сторону true (отзыв согласия = отвязка аккаунта).
 */

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));

  const profile =
    (await getChildProfile(childId)) ??
    (user.role === 'child'
      ? await ensureChildProfile({ childId, parentId: user.parentId ?? null, displayName: user.name ?? 'Друг' })
      : null);

  return jsonOk({ childId, profile, plan: await planForChild(childId) });
});

export const PATCH = route(async (req: Request) => {
  const user = await requireUser();

  if (user.role === 'child') {
    // Ребёнок не меняет ни согласие, ни возрастную группу — только читает.
    return jsonOk(
      { error: 'Профиль ребёнка меняет родитель', code: 'forbidden_for_child' },
      { status: 403 },
    );
  }

  const url = new URL(req.url);
  const childId = await assertChildAccess(user, url.searchParams.get('childId'));
  const body = childProfileSchema.parse(await req.json());

  const child = await prisma.user.findUnique({ where: { id: childId }, select: { parentId: true } });
  const ownerId = user.role === 'admin' ? child?.parentId ?? user.id : user.id;
  const profile = await updateChildProfile(childId, ownerId, body);

  await auditRequest(req, {
    userId: user.id,
    actorRole: user.role,
    action: 'child_profile_updated',
    metadata: {
      childId,
      updated: Object.keys(body),
      consentGiven: body.consent === true ? true : undefined,
    },
  });

  return jsonOk({ childId, profile });
});

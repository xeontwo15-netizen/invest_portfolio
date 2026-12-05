import { assertChildAccess, requirePageUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

/** Цели ребёнка — каркас, данные появятся вместе с сущностью Goal. */
export default async function ChildGoalsPage() {
  const user = await requirePageUser();
  await assertChildAccess(user, null);

  return (
    <section>
      <h1>Мои цели</h1>
      <p className="muted">TODO: копилка целей (Goal) — вне текущего скоупа схемы.</p>
    </section>
  );
}

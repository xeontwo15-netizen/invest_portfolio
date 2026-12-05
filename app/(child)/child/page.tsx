import { assertChildAccess, requirePageUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Портфель ребёнка (read-only): суммы по активам без брокерских подключений. */
export default async function ChildHomePage() {
  const user = await requirePageUser();
  const childId = await assertChildAccess(user, null);

  const child = await prisma.user.findUnique({
    where: { id: childId },
    select: { name: true, email: true, portfolios: { select: { id: true, name: true, baseCurrency: true } } },
  });

  return (
    <section>
      <h1>Мой портфель</h1>
      <p className="muted">{child?.name ?? child?.email}</p>
      {child && child.portfolios.length > 0 ? (
        <ul>
          {child.portfolios.map((p) => (
            <li key={p.id}>
              {p.name} · {p.baseCurrency}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Портфель пока пуст.</p>
      )}
    </section>
  );
}

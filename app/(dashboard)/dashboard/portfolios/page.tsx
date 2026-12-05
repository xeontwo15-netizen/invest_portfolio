import { requirePageUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Список портфелей — каркас страницы. */
export default async function PortfoliosPage() {
  const user = await requirePageUser();
  const portfolios = await prisma.portfolio.findMany({
    where: user.role === 'admin' ? {} : { userId: user.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, baseCurrency: true, isDefault: true },
  });

  return (
    <section>
      <h1>Портфели</h1>
      <ul>
        {portfolios.map((p) => (
          <li key={p.id}>
            {p.name} · {p.baseCurrency}
            {p.isDefault ? ' · по умолчанию' : ''}
          </li>
        ))}
      </ul>
      {portfolios.length === 0 && <p className="muted">Пока пусто.</p>}
    </section>
  );
}

import { requirePageUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Активы: таблица без цен — цена подтягивается из последней Valuation на лету. */
export default async function AssetsPage() {
  const user = await requirePageUser();
  const assets = await prisma.asset.findMany({
    where: user.role === 'admin' ? {} : { portfolio: { userId: user.id } },
    orderBy: [{ status: 'asc' }, { openedAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      name: true,
      type: true,
      ticker: true,
      currency: true,
      quantity: true,
      status: true,
    },
  });

  return (
    <section>
      <h1>Активы</h1>
      <table>
        <thead>
          <tr>
            <th>Название</th>
            <th>Тип</th>
            <th>Тикер</th>
            <th>Количество</th>
            <th>Статус</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((a) => (
            <tr key={a.id}>
              <td>{a.name}</td>
              <td>{a.type}</td>
              <td>{a.ticker ?? '—'}</td>
              <td>
                {a.quantity.toString()} {a.currency}
              </td>
              <td>{a.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {assets.length === 0 && <p className="muted">Активов нет. POST /api/assets</p>}
    </section>
  );
}

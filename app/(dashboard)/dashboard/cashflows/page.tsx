import { requirePageUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Календарь выплат: ближайшие ожидаемые денежные потоки. */
export default async function CashflowsPage() {
  const user = await requirePageUser();
  const items = await prisma.cashflow.findMany({
    where: {
      ...(user.role === 'admin' ? {} : { asset: { portfolio: { userId: user.id } } }),
      status: { in: ['planned', 'expected'] },
    },
    orderBy: { dateExpected: 'asc' },
    take: 100,
    select: {
      id: true,
      type: true,
      amount: true,
      currency: true,
      dateExpected: true,
      status: true,
      asset: { select: { name: true } },
    },
  });

  return (
    <section>
      <h1>Ожидаемые доходы</h1>
      <table>
        <thead>
          <tr>
            <th>Дата</th>
            <th>Актив</th>
            <th>Тип</th>
            <th>Сумма</th>
            <th>Статус</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id}>
              <td>{c.dateExpected.toISOString().slice(0, 10)}</td>
              <td>{c.asset.name}</td>
              <td>{c.type}</td>
              <td>
                {c.amount.toString()} {c.currency}
              </td>
              <td>{c.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.length === 0 && <p className="muted">Запланированных выплат нет.</p>}
    </section>
  );
}

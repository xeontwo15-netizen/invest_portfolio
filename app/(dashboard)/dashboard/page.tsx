import { requirePageUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';
import { getPortfolioSnapshot } from '@/lib/portfolio-metrics';

export const dynamic = 'force-dynamic';

/** Обзор портфелей: цифры считаются на лету из Valuation + Cashflow. */
export default async function DashboardPage() {
  const user = await requirePageUser();

  const portfolios = await prisma.portfolio.findMany({
    where: user.role === 'admin' ? {} : { userId: user.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, baseCurrency: true, _count: { select: { assets: true } } },
  });

  const first = portfolios[0];
  const snapshot = first ? await getPortfolioSnapshot(first.id) : null;

  return (
    <section>
      <h1>Обзор</h1>
      {portfolios.length === 0 ? (
        <p className="muted">
          Портфелей пока нет. Создайте первый: <code>POST /api/portfolios</code>.
        </p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>Портфель</th>
                <th>Базовая валюта</th>
                <th>Активов</th>
              </tr>
            </thead>
            <tbody>
              {portfolios.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.baseCurrency}</td>
                  <td>{p._count.assets}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {snapshot && (
            <p>
              Стоимость: <strong>{snapshot.totals.currentValue.toFixed(2)}</strong> {first?.baseCurrency} · получено
              доходом: <strong>{snapshot.totals.incomeReceived.toFixed(2)}</strong> · ожидается:{' '}
              <strong>{snapshot.totals.incomePlanned.toFixed(2)}</strong>
            </p>
          )}
        </>
      )}
    </section>
  );
}

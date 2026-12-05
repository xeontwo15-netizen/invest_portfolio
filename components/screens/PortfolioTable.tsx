import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Table, TableBody, TableCell, TableFoot, TableFootCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui/Table';
import { formatDate, formatMoney, formatNumber, formatPercent } from '@/lib/format';
import { ASSET_TYPE_LABEL, UNIT_LABEL, labelOf } from '@/lib/labels';
import type { DashboardAssetRow } from '@/lib/screens/dashboard';
import styles from './PortfolioTable.module.css';

/**
 * Таблица портфеля — основной рабочий инструмент (ритм CSFOLDER: плотно,
 * но с воздухом).
 *
 * Серверный компонент. Клиентского поведения нет намеренно: сортировка и
 * фильтры пока живут в query-параметрах API, а не в состоянии таблицы.
 * Ссылка — на /asset/[id]; строка целиком остаётся текстом, чтобы не ломать
 * выделение и не превращать таблицу в набор кнопок.
 *
 * Мобильная вёрстка: на узком экране прячем второстепенные колонки
 * (количество, доход), оставляя «Актив / Стоимость / Доходность» — их
 * достаточно, чтобы ответить «сколько у меня и как идёт».
 */
export function PortfolioTable({ assets, baseCurrency }: { assets: DashboardAssetRow[]; baseCurrency: string }) {
  return (
    <Table density="compact" className={styles.table}>
      <TableHead>
        <TableRow>
          <TableHeaderCell>Актив</TableHeaderCell>
          <TableHeaderCell align="right" className={styles.colQty}>
            Кол-во
          </TableHeaderCell>
          <TableHeaderCell align="right">Стоимость</TableHeaderCell>
          <TableHeaderCell align="right" className={styles.colIncome}>
            Получено
          </TableHeaderCell>
          <TableHeaderCell align="right" className={styles.colPlan}>
            План
          </TableHeaderCell>
          <TableHeaderCell align="right">Доходность</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {assets.map((asset) => (
          <TableRow key={asset.id}>
            <TableCell>
              <div className={styles.assetCell}>
                <Link href={`/asset/${asset.id}`} className={styles.assetLink}>
                  {asset.name}
                </Link>
                <div className={styles.meta}>
                  <Badge tone="neutral" size="sm">
                    {labelOf(ASSET_TYPE_LABEL, asset.type)}
                  </Badge>
                  {asset.isPriceStale ? (
                    <Badge tone="warning" size="sm" dot>
                      цена не сегодня
                    </Badge>
                  ) : null}
                  <span className={styles.metaText}>
                    {asset.valueDate ? `оценка ${formatDate(asset.valueDate)}` : 'нет оценок'}
                  </span>
                </div>
              </div>
            </TableCell>
            <TableCell align="right" muted className={styles.colQty}>
              {formatNumber(asset.quantity)} {labelOf(UNIT_LABEL, asset.unit, asset.unit)}
            </TableCell>
            <TableCell align="right" className={styles.value}>
              {asset.currentValue === null ? '—' : formatMoney(asset.currentValue, asset.currency)}
            </TableCell>
            <TableCell align="right" muted className={styles.colIncome}>
              {asset.incomeReceived > 0 ? formatMoney(asset.incomeReceived, asset.currency) : '—'}
            </TableCell>
            <TableCell align="right" muted className={styles.colPlan}>
              {asset.incomePlanned > 0 ? formatMoney(asset.incomePlanned, asset.currency) : '—'}
            </TableCell>
            <TableCell align="right" className={styles.returnCell}>
              {asset.totalReturnPct === null ? (
                <span className={styles.neutral}>—</span>
              ) : (
                <span className={asset.totalReturnPct >= 0 ? styles.up : styles.down}>{formatPercent(asset.totalReturnPct)}</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFoot>
        <TableRow>
          <TableFootCell>Итого</TableFootCell>
          <TableFootCell align="right" className={styles.colQty}>
            —
          </TableFootCell>
          <TableFootCell align="right">{formatMoney(
            assets.reduce((sum, asset) => sum + (asset.currentValue ?? 0), 0),
            baseCurrency,
          )}</TableFootCell>
          <TableFootCell align="right" className={styles.colIncome}>
            {formatMoney(
              assets.reduce((sum, asset) => sum + asset.incomeReceived, 0),
              baseCurrency,
            )}
          </TableFootCell>
          <TableFootCell align="right" className={styles.colPlan}>
            {formatMoney(
              assets.reduce((sum, asset) => sum + asset.incomePlanned, 0),
              baseCurrency,
            )}
          </TableFootCell>
          <TableFootCell align="right">—</TableFootCell>
        </TableRow>
      </TableFoot>
    </Table>
  );
}

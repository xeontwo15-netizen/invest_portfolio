import { formatDate, formatMoney } from '@/lib/format';
import styles from './ValuationChart.module.css';

/**
 * График стоимости позиции — серверный SVG.
 *
 * Почему не chart-библиотека: график здесь один и простой (линия + заливка),
 * а любая библиотека тянет 40–80 КБ JS в клиентский бандл и требует
 * гидратации. SVG рисуется на сервере, весит ~2 КБ, печатается и работает
 * без JS. Интерактивные подсказки — <title> на точках: нативный браузерный
 * тултип, без обработчиков.
 *
 * Пропсы:
 *   points   — [{ date, value }] в хронологическом порядке (минимум 2);
 *   currency — подпись валюты для подсказок;
 *   label    — что за ряд (для aria-label).
 */

export type ChartPoint = { date: string; value: number };

const WIDTH = 720;
const HEIGHT = 220;
const PAD_X = 6;
const PAD_Y = 14;

export function ValuationChart({ points, currency, label = 'Стоимость позиции' }: { points: ChartPoint[]; currency: string; label?: string }) {
  if (points.length < 2) {
    return (
      <div className={styles.empty}>
        <p>Для графика нужно хотя бы две оценки. Добавьте оценку в карточке актива — линия появится сразу.</p>
      </div>
    );
  }

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(max * 0.02, 1); // плоский ряд тоже должен рисоваться
  const innerW = WIDTH - PAD_X * 2;
  const innerH = HEIGHT - PAD_Y * 2;

  const x = (index: number) => PAD_X + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => PAD_Y + innerH - ((value - min) / span) * innerH;

  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${HEIGHT} L${x(0).toFixed(1)},${HEIGHT} Z`;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const delta = last.value - first.value;
  const deltaPct = first.value > 0 ? (delta / first.value) * 100 : null;
  const growing = delta >= 0;

  const summary = `${label}: от ${formatMoney(first.value, currency)} (${formatDate(first.date)}) до ${formatMoney(last.value, currency)} (${formatDate(last.date)}).`;

  return (
    <figure className={styles.figure}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={styles.svg}
        role="img"
        aria-label={`${summary} Точек: ${points.length}.`}
      >
        <defs>
          <linearGradient id="valuationFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--accent)', stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: 'var(--accent)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((fraction) => (
          <line
            key={fraction}
            x1={PAD_X}
            x2={WIDTH - PAD_X}
            y1={PAD_Y + innerH * fraction}
            y2={PAD_Y + innerH * fraction}
            className={styles.grid}
          />
        ))}

        <path d={area} fill="url(#valuationFill)" />
        <path d={line} className={growing ? styles.lineUp : styles.lineDown} />

        {points.map((point, index) => (
          <circle key={`${point.date}-${index}`} cx={x(index)} cy={y(point.value)} r={index === points.length - 1 ? 4 : 2.5} className={styles.dot}>
            <title>{`${formatDate(point.date)}: ${formatMoney(point.value, currency)}`}</title>
          </circle>
        ))}
      </svg>

      <figcaption className={styles.caption}>
        <span>
          {formatDate(first.date)} → {formatDate(last.date)}
        </span>
        <span className={styles.range}>
          {formatMoney(min, currency)} … {formatMoney(max, currency)}
        </span>
        <span className={growing ? styles.deltaUp : styles.deltaDown}>
          {formatMoney(delta, currency)} {deltaPct === null ? '' : `(${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)} %)`}
        </span>
      </figcaption>
    </figure>
  );
}

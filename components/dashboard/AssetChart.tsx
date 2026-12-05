'use client';

import { useId, useMemo, useState } from 'react';

import styles from './AssetChart.module.css';

export type ChartPoint = { date: string; value: number };

export type AssetChartProps = {
  points: ChartPoint[];
  currency: string;
  height?: number;
  /** Показывать подсказку по точке под курсором (мышь и клавиатура). */
  interactive?: boolean;
  className?: string;
};

/**
 * AssetChart — график стоимости актива.
 *
 * Решение: не тянем recharts. У нас уже есть серверный SVG-график стоимости, и
 * для линии из 24 точек библиотека стоит ~120 КБ бандла, принося тултипы,
 * которые здесь делаются десятком строк. Цвета берутся из токенов
 * (`--chart-1`, `--accent`), поэтому тема меняется без перерисовки.
 * Если понадобятся стековые/свечные графики — подключаем recharts точечно
 * в этом файле, интерфейс пропсов не меняется.
 *
 * Доступность: `role="img"` + aria-label с диапазоном; при interactive точки
 * достижимы с клавиатуры (Tab по точкам, стрелки — не нужны, они статичны).
 */
export function AssetChart({ points, currency, height = 240, interactive = true, className }: AssetChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId();

  const geometry = useMemo(() => {
    const width = 640;
    const padding = { top: 16, right: 16, bottom: 24, left: 16 };
    const innerW = width - padding.left - padding.right;
    const innerH = height - padding.top - padding.bottom;
    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;

    const coords = points.map((point, index) => ({
      x: padding.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW),
      y: padding.top + innerH - ((point.value - min) / span) * innerH,
      point,
    }));

    const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const area = `${line} L${(coords.at(-1)?.x ?? 0).toFixed(1)} ${(padding.top + innerH).toFixed(1)} L${(
      coords[0]?.x ?? 0
    ).toFixed(1)} ${(padding.top + innerH).toFixed(1)} Z`;

    return { width, height, coords, line, area, min, max, padding, innerH };
  }, [points, height]);

  if (points.length === 0) {
    return <p className={styles.empty}>Пока нет оценок — добавьте первую, и график появится.</p>;
  }

  const first = points[0]?.value ?? 0;
  const last = points.at(-1)?.value ?? 0;
  const deltaPct = first === 0 ? 0 : ((last - first) / first) * 100;
  const active = hover === null ? null : geometry.coords[hover];

  return (
    <figure className={[styles.figure, className].filter(Boolean).join(' ')}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        role="img"
        aria-label={`График стоимости: от ${geometry.min.toFixed(0)} до ${geometry.max.toFixed(0)} ${currency} за ${
          points.length
        } точек`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={geometry.area} fill={`url(#${gradientId})`} />
        <path d={geometry.line} className={styles.line} />

        {geometry.coords.map((coord, index) => (
          <g key={coord.point.date}>
            <circle
              cx={coord.x}
              cy={coord.y}
              r={hover === index ? 5 : 3}
              className={[styles.dot, hover === index ? styles.dotActive : ''].filter(Boolean).join(' ')}
              tabIndex={interactive ? 0 : undefined}
              role={interactive ? 'button' : undefined}
              aria-label={`${coord.point.date}: ${coord.point.value.toFixed(0)} ${currency}`}
              onMouseEnter={() => interactive && setHover(index)}
              onMouseLeave={() => interactive && setHover(null)}
              onFocus={() => interactive && setHover(index)}
              onBlur={() => interactive && setHover(null)}
            >
              <title>{`${coord.point.date}: ${coord.point.value.toFixed(0)} ${currency}`}</title>
            </circle>
          </g>
        ))}

        {active ? (
          <g className={styles.tooltip} pointerEvents="none">
            <line x1={active.x} x2={active.x} y1={geometry.padding.top} y2={geometry.padding.top + geometry.innerH} />
            <rect x={Math.min(active.x + 8, geometry.width - 132)} y={Math.max(active.y - 34, 4)} width="124" height="26" rx="6" />
            <text
              x={Math.min(active.x + 16, geometry.width - 124)}
              y={Math.max(active.y - 16, 22)}
            >{`${active.point.value.toFixed(0)} ${currency}`}</text>
          </g>
        ) : null}
      </svg>

      <figcaption className={styles.caption}>
        <span>{points[0]?.date}</span>
        <span className={deltaPct >= 0 ? styles.up : styles.down}>
          {deltaPct >= 0 ? '+' : '−'}
          {Math.abs(deltaPct).toFixed(1)} % за период
        </span>
        <span>{points.at(-1)?.date}</span>
      </figcaption>
    </figure>
  );
}

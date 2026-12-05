import styles from './Table.module.css';

/**
 * Table — плотная таблица данных (CSFOLDER-ритм) для портфеля и операций.
 *
 * Почему набор из нескольких компонентов, а не <Table columns rows />:
 * у трекера строки разной природы (актив, оценка, выплата), и колонки задаются
 * на месте. Конфигурация «колонки-массивом» быстро превращается в DSL, который
 * никто не читает.
 *
 * Props Table:       density? — 'comfortable' (default) | 'compact'; className; children.
 * Props TableHead:   children (TableRow с TableHeaderCell).
 * Props TableBody:   children.
 * Props TableRow:    selected?; onRowClick? (кликабельная строка, фокус с клавиатуры).
 * Props TableHeaderCell:
 *      align? 'left' | 'right' | 'center';
 *      sortable? boolean; sorted? 'asc' | 'desc' | false; onSort? () => void;
 *      width? CSS-ширина;
 *      colSpan?.
 * Props TableCell:   align?; muted?; nowrap?; colSpan?; rowSpan?; title?.
 * Props TableFooter/TableFootCell: итоги, прижаты к низу.
 *
 * Доступность: <caption> обязателен при наличии данных (Table.Caption);
 * сортировка — кнопка внутри <th aria-sort="ascending|descending|none">.
 */
export function Table({
  children,
  className,
  density = 'comfortable',
}: {
  children: React.ReactNode;
  className?: string;
  density?: 'comfortable' | 'compact';
}) {
  return (
    <div className={styles.wrapper}>
      <table className={[styles.table, className].filter(Boolean).join(' ')} data-density={density}>
        {children}
      </table>
    </div>
  );
}

export function TableCaption({ children }: { children: React.ReactNode }) {
  return <caption className={styles.caption}>{children}</caption>;
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return <thead className={styles.head}>{children}</thead>;
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function TableRow({
  children,
  selected = false,
  onRowClick,
}: {
  children: React.ReactNode;
  selected?: boolean;
  onRowClick?: () => void;
}) {
  return (
    <tr
      className={styles.row}
      data-selected={selected}
      onClick={onRowClick}
      tabIndex={onRowClick ? 0 : undefined}
      onKeyDown={
        onRowClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onRowClick();
              }
            }
          : undefined
      }
      style={onRowClick ? { cursor: 'pointer' } : undefined}
    >
      {children}
    </tr>
  );
}

const SORT_ICONS = { asc: '▲', desc: '▼', none: '↕' } as const;

export function TableHeaderCell({
  children,
  align = 'left',
  sortable = false,
  sorted = false,
  onSort,
  width,
  colSpan,
  title,
  className,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  sorted?: 'asc' | 'desc' | false;
  onSort?: () => void;
  width?: number | string;
  colSpan?: number;
  title?: string;
  className?: string;
}) {
  const ariaSort = sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : sortable ? 'none' : undefined;

  return (
    <th
      scope="col"
      title={title}
      colSpan={colSpan}
      style={{ width }}
      aria-sort={ariaSort}
      className={[
        styles.headCell,
        align === 'right' ? styles.numeric : '',
        align === 'center' ? styles.center : '',
        sorted ? styles.sorted : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {sortable && onSort ? (
        <button type="button" className={styles.sortButton} onClick={onSort}>
          <span>{children}</span>
          <span className={styles.sortIcon} aria-hidden>
            {SORT_ICONS[sorted || 'none']}
          </span>
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({
  children,
  align = 'left',
  muted = false,
  nowrap = false,
  colSpan,
  rowSpan,
  title,
  className,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  muted?: boolean;
  nowrap?: boolean;
  colSpan?: number;
  rowSpan?: number;
  title?: string;
  className?: string;
}) {
  return (
    <td
      colSpan={colSpan}
      rowSpan={rowSpan}
      title={title}
      className={[
        styles.cell,
        align === 'right' ? styles.numeric : '',
        align === 'center' ? styles.center : '',
        muted ? styles.muted : '',
        nowrap ? styles.nowrap : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </td>
  );
}

export function TableFoot({ children }: { children: React.ReactNode }) {
  return <tfoot>{children}</tfoot>;
}

export function TableFootCell({
  children,
  align = 'left',
  colSpan,
  className,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  colSpan?: number;
  className?: string;
}) {
  return (
    <td
      colSpan={colSpan}
      className={[
        styles.footCell,
        align === 'right' ? styles.numeric : '',
        align === 'center' ? styles.center : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </td>
  );
}

/** Пустая таблица: сообщение внутри сетки вместо «пустоты под шапкой». */
export function TableEmpty({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className={styles.empty}>
        {children}
      </td>
    </tr>
  );
}

/** Скелет строк на время загрузки — та же высота строк, что у данных. */
export function TableLoadingRows({ rows = 5, columns }: { rows?: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex}>
          {Array.from({ length: columns }).map((__, colIndex) => (
            <td key={colIndex} className={styles.skeletonCell}>
              <div
                aria-hidden
                style={{
                  height: 12,
                  width: `${60 + ((rowIndex + colIndex) % 3) * 15}%`,
                  borderRadius: 4,
                  background: 'var(--bg-surface-2)',
                }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

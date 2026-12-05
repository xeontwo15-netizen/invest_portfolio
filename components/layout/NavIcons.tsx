import type { NavIconName } from '@/lib/nav';

/**
 * Иконки навигации — инлайн-SVG, 20×20, `stroke: currentColor`.
 *
 * Свои, а не lucide-react: набор нужен ровно на 9 иконок, а зависимость
 * тянет ~30 КБ и свою систему стилей. Если набор вырастет — менять здесь,
 * не в разметке.
 */
type IconProps = { className?: string };

const base = (children: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

const ICONS: Record<NavIconName, (props: IconProps) => React.ReactElement> = {
  overview: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <rect x="3" y="3" width="7" height="8" rx="2" />
          <rect x="14" y="3" width="7" height="5" rx="2" />
          <rect x="3" y="15" width="7" height="6" rx="2" />
          <rect x="14" y="12" width="7" height="9" rx="2" />
        </>,
      )}
    </span>
  ),
  portfolios: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          <path d="M3 11h18" />
        </>,
      )}
    </span>
  ),
  assets: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <path d="M4 19V5" />
          <path d="M4 19h16" />
          <path d="M7 15l4-5 3 3 4-6" />
        </>,
      )}
    </span>
  ),
  cashflows: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.5 9.5h5M9.5 12h5M12 9.5V17" />
        </>,
      )}
    </span>
  ),
  calendar: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
          <path d="M3.5 10h17M8 3.5v3M16 3.5v3" />
        </>,
      )}
    </span>
  ),
  import: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <path d="M12 4v10" />
          <path d="M8.5 10.5 12 14l3.5-3.5" />
          <path d="M4.5 17.5v1a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1" />
        </>,
      )}
    </span>
  ),
  brokers: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <path d="M3.5 20h17" />
          <path d="M6 20V9M10.5 20V5M15 20v-7M19.5 20v-11" />
        </>,
      )}
    </span>
  ),
  settings: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11.5 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21.4 11a2 2 0 1 1 0 4Z" />
        </>,
      )}
    </span>
  ),
  child: ({ className }) => (
    <span className={className}>
      {base(
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
        </>,
      )}
    </span>
  ),
};

export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className} />;
}

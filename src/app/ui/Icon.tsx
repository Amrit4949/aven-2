import { ICONS, type IconName } from './icons';

export function Icon({ name, size = 18 }: { name: IconName; size?: 14 | 16 | 18 | 20 }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The mark: an A whose bar is a red square. */
export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 21L10.2 3h3.6L21 21h-3.7L12 7.2 6.7 21z" fill="var(--text)" />
      <rect x="9.3" y="14.5" width="5.4" height="5.4" fill="var(--accent)" />
    </svg>
  );
}

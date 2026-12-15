import type { Marking, MarkingColor } from '@montaro/geo';

import { cn } from '../lib/cn';

export const MARKING_FILL: Record<MarkingColor, string> = {
  red: '#D7263D',
  blue: '#1E5BB8',
  yellow: '#E8B400',
  other: '#6B7A70',
  unknown: '#6B7A70',
};

/** px. `lg` is the plate at the start of a trail card (#604). */
const SIZES = { sm: 20, md: 24, lg: 52 } as const;

const INK = '#101915';
const PAPER = '#FFFFFF';

/**
 * The painted plate, drawn on a 32×32 grid like the map sprite (`packages/map-style/sprites/svg`):
 * stripe and cross fill a white square edge to edge; the dot sits in a white circle and the
 * triangle in a white triangle, each outlined in black.
 */
function Plate({ marking, outline }: { marking: Marking | null; outline: number }) {
  const fill = MARKING_FILL[marking?.color ?? 'unknown'];
  const square = (
    <rect x="1" y="1" width="30" height="30" fill="none" stroke={INK} strokeWidth={outline} />
  );
  switch (marking?.shape) {
    case 'stripe':
      return (
        <>
          <rect x="1" y="1" width="30" height="30" fill={PAPER} />
          <rect data-symbol="stripe" x="11" y="1" width="10" height="30" fill={fill} />
          {square}
        </>
      );
    case 'cross':
      return (
        <>
          <rect x="1" y="1" width="30" height="30" fill={PAPER} />
          <path data-symbol="cross" d="M11 1h10v10h10v10H21v10H11V21H1V11h10z" fill={fill} />
          {square}
        </>
      );
    case 'triangle':
      return (
        <>
          <path d="M16 2.5 30.5 28.5H1.5z" fill={PAPER} stroke={INK} strokeWidth={outline} strokeLinejoin="round" />
          <path data-symbol="triangle" d="M16 12 23.5 25H8.5z" fill={fill} />
        </>
      );
    case 'dot':
      return (
        <>
          <circle cx="16" cy="16" r="14.5" fill={PAPER} stroke={INK} strokeWidth={outline} />
          <circle data-symbol="dot" cx="16" cy="16" r="8" fill={fill} />
        </>
      );
    default:
      return (
        <>
          <rect x="1" y="1" width="30" height="30" rx="6" fill={PAPER} stroke={INK} strokeWidth={outline} />
          <circle data-symbol="unknown" cx="16" cy="16" r="9.6" fill={fill} />
          <path
            d="M12.9 13.7a3.2 3.2 0 1 1 4.8 2.8c-1 .6-1.7 1.2-1.7 2.2"
            stroke={PAPER}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="16" cy="22" r="1.4" fill={PAPER} />
        </>
      );
  }
}

export interface MarkingBadgeProps {
  marking: Marking | null;
  /** The text for this marking, e.g. from `markingLabel` (translated by the caller). */
  label: string;
  size?: keyof typeof SIZES;
  /** With false, only the symbol is shown and the label becomes its accessible name. */
  showLabel?: boolean;
  className?: string;
}

/**
 * A trail marking as painted in the mountains: a white square (stripe, cross), circle (dot) or
 * triangle (triangle) with the coloured symbol, outlined in black like the real plates.
 */
export function MarkingBadge({
  marking,
  label,
  size = 'md',
  showLabel = true,
  className,
}: MarkingBadgeProps) {
  const px = SIZES[size];
  const symbol = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 32 32"
      data-shape={marking?.shape ?? 'none'}
      data-color={marking?.color ?? 'none'}
      {...(showLabel ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
      className="shrink-0"
    >
      <Plate marking={marking} outline={1} />
    </svg>
  );
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-text',
        size === 'md' ? 'text-base' : 'text-sm',
        className,
      )}
    >
      {symbol}
      {showLabel ? <span>{label}</span> : null}
    </span>
  );
}

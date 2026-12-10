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

/** The black outline around the coloured symbol, as on the painted plates (#727). */
const OUTLINE = { stroke: '#101915', strokeLinejoin: 'round' } as const;

function Symbol({ marking, outline }: { marking: Marking | null; outline: number }) {
  const fill = MARKING_FILL[marking?.color ?? 'unknown'];
  const stroke = { ...OUTLINE, strokeWidth: outline };
  switch (marking?.shape) {
    case 'stripe':
      return (
        <rect data-symbol="stripe" x="8" y="0.5" width="8" height="23" fill={fill} {...stroke} />
      );
    case 'cross':
      return (
        <path data-symbol="cross" d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill={fill} {...stroke} />
      );
    case 'triangle':
      return <path data-symbol="triangle" d="M12 4 20 19H4z" fill={fill} {...stroke} />;
    case 'dot':
      return <circle data-symbol="dot" cx="12" cy="12" r="6" fill={fill} {...stroke} />;
    default:
      return (
        <text
          data-symbol="unknown"
          x="12"
          y="17"
          textAnchor="middle"
          fontSize="14"
          fontWeight="700"
          fill={fill}
        >
          ?
        </text>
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
 * A trail marking as painted in the mountains: a white square with the coloured symbol, outlined in
 * black like the real plates.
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
      viewBox="0 0 24 24"
      data-shape={marking?.shape ?? 'none'}
      data-color={marking?.color ?? 'none'}
      {...(showLabel ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
      className="shrink-0"
    >
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="23"
        rx="2"
        fill="#FFFFFF"
        stroke={size === 'lg' ? '#8C948F' : '#101915'}
        strokeWidth={size === 'lg' ? 0.5 : 1}
      />
      <Symbol marking={marking} outline={size === 'lg' ? 0.6 : 1} />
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

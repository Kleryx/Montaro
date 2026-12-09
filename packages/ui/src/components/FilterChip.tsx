import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export interface FilterChipProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  label: string;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  count?: number;
  /**
   * Shows 1–4 rising steps before the label, filled up to this level (e.g. effort: easy = 1,
   * very hard = 4). Decorative: the label carries the meaning.
   */
  level?: 1 | 2 | 3 | 4;
  /** `glass`: floats over the map on an opaque surface; the selected chip turns spruce. */
  variant?: 'solid' | 'glass';
  tone?: GlassTone;
}

export function FilterChip({
  label,
  selected,
  onSelectedChange,
  count,
  level,
  variant = 'solid',
  tone = 'auto',
  className,
  ...props
}: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        `mt-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 text-sm ${focusRing}`,
        variant === 'glass'
          ? `${glassClasses(tone)} mt-glass-item font-semibold`
          : selected
            ? 'border border-brand bg-brand font-semibold text-on-brand'
            : 'border border-border-strong bg-surface text-text hover:bg-surface-muted',
        className,
      )}
      {...props}
    >
      {level ? <LevelSteps level={level} /> : selected ? <span aria-hidden="true">✓</span> : null}
      {label}
      {count === undefined ? null : <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  );
}

const STEP_HEIGHTS = [6, 9, 12, 15] as const;

/** Four rising bars in the text colour; the ones above the level are faint. */
function LevelSteps({ level }: { level: 1 | 2 | 3 | 4 }) {
  return (
    <span aria-hidden="true" className="inline-flex h-[15px] items-end gap-0.5">
      {STEP_HEIGHTS.map((height, index) => (
        <span
          key={height}
          className={cn('w-[3px] rounded-[1px] bg-current', index < level ? '' : 'opacity-25')}
          style={{ height }}
        />
      ))}
    </span>
  );
}

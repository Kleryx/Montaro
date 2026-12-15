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
  /** Classes of the steps only (e.g. their colour, `text-…`), so the colour sits on the icon, not on the edge. */
  levelClassName?: string;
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
  levelClassName,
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
        `mt-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm ${focusRing}`,
        variant === 'glass'
          ? `${glassClasses(tone)} mt-glass-item font-semibold`
          : selected
            ? 'border border-brand bg-brand font-semibold text-on-brand'
            : 'border border-border-strong bg-surface text-text hover:bg-surface-muted',
        className,
      )}
      {...props}
    >
      {level ? (
        <LevelSteps level={level} className={levelClassName} />
      ) : selected ? (
        <span aria-hidden="true">✓</span>
      ) : null}
      {label}
      {level && selected ? <span aria-hidden="true">✓</span> : null}
      {count === undefined ? null : <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  );
}

const STEP_HEIGHTS = [6, 9, 12, 15] as const;

/** Four rising bars in the text colour; the ones above the level are faint. */
function LevelSteps({ level, className }: { level: 1 | 2 | 3 | 4; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('inline-flex h-[15px] items-end gap-0.5', className)}>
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

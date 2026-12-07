import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export interface FilterChipProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  label: string;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  count?: number;
  /** `glass`: floats over the map; the selected chip turns near-white. */
  variant?: 'solid' | 'glass';
  tone?: GlassTone;
}

export function FilterChip({
  label,
  selected,
  onSelectedChange,
  count,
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
        `mt-press inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm ${focusRing}`,
        variant === 'glass'
          ? `${glassClasses(tone)} mt-glass-item font-semibold`
          : selected
            ? 'border border-brand bg-brand font-semibold text-on-brand'
            : 'border border-border-strong bg-surface text-text hover:bg-surface-muted',
        className,
      )}
      {...props}
    >
      {selected ? <span aria-hidden="true">✓</span> : null}
      {label}
      {count === undefined ? null : <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  );
}

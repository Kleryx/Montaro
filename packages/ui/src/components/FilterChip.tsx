import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface FilterChipProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  label: string;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  count?: number;
}

export function FilterChip({
  label,
  selected,
  onSelectedChange,
  count,
  className,
  ...props
}: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${focusRing}`,
        selected
          ? 'border-brand bg-brand font-semibold text-on-brand'
          : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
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

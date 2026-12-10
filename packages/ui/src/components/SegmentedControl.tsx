import { ToggleGroup } from 'radix-ui';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface SegmentedOption {
  value: string;
  label: string;
}

export interface SegmentedControlProps {
  label: string;
  options: SegmentedOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** Spread the options over the whole width, in equal columns. */
  fullWidth?: boolean;
  className?: string;
}

/** One choice out of a few, always one selected. */
export function SegmentedControl({
  label,
  options,
  value,
  onValueChange,
  fullWidth = false,
  className,
}: SegmentedControlProps) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next);
      }}
      className={cn(
        'gap-0.5 rounded-full bg-surface-muted p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]',
        fullWidth ? 'grid w-full auto-cols-fr grid-flow-col' : 'inline-flex',
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            'min-h-11 min-w-11 cursor-pointer rounded-full text-sm font-medium text-text-muted transition-[background-color,color,box-shadow] duration-200 hover:text-text data-[state=on]:bg-surface data-[state=on]:font-semibold data-[state=on]:text-text data-[state=on]:shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.05)] motion-reduce:transition-none',
            fullWidth ? 'min-w-0 px-2' : 'px-4',
            focusRing,
          )}
        >
          {/* The bold copy keeps the width of the selected weight, so a click never reflows the row. */}
          <span className="inline-grid">
            <span className="[grid-area:1/1]">{option.label}</span>
            <span aria-hidden="true" className="invisible font-semibold [grid-area:1/1]">
              {option.label}
            </span>
          </span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

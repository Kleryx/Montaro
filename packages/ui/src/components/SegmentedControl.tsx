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
  className?: string;
}

/** One choice out of a few, always one selected. */
export function SegmentedControl({
  label,
  options,
  value,
  onValueChange,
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
        'inline-flex rounded-full border border-border-strong bg-surface p-0.5',
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className={`mt-ease min-h-11 min-w-11 rounded-full px-4 text-sm text-text data-[state=on]:bg-brand data-[state=on]:font-semibold data-[state=on]:text-on-brand ${focusRing}`}
        >
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

import { Slider as RadixSlider } from 'radix-ui';
import { useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface SliderProps {
  label: string;
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Text read by screen readers and shown next to the label, e.g. "12 km". */
  formatValue?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}

export function Slider({ label, formatValue, className, ...props }: SliderProps) {
  const id = useId();
  const current = props.value ?? props.defaultValue ?? [props.min ?? 0];
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex justify-between text-sm">
        <span id={id} className="font-medium text-text">
          {label}
        </span>
        {formatValue ? (
          <output className="tabular-nums text-text-muted">
            {current.map(formatValue).join(' – ')}
          </output>
        ) : null}
      </div>
      <RadixSlider.Root className="relative flex h-11 touch-none items-center" {...props}>
        <RadixSlider.Track className="relative h-1.5 grow rounded-full bg-border">
          <RadixSlider.Range className="absolute h-full rounded-full bg-brand" />
        </RadixSlider.Track>
        {current.map((value, index) => (
          <RadixSlider.Thumb
            // Thumbs keep their position in the value array.
            key={index}
            aria-labelledby={id}
            aria-valuetext={formatValue ? formatValue(value) : undefined}
            className={`block size-6 rounded-full border-2 border-brand bg-surface ${focusRing}`}
          />
        ))}
      </RadixSlider.Root>
    </div>
  );
}

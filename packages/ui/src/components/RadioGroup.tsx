import { RadioGroup as RadixRadioGroup } from 'radix-ui';
import { useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface RadioOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  /** Shown above the options and read as the group's name. */
  label: string;
  options: RadioOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** `row` (default): the options on one line, wrapping when there is no room. */
  orientation?: 'row' | 'column';
  name?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * One choice out of a few, with every option visible: Muntaro's radio buttons (a dark ring with a
 * dark dot when chosen), the same as the base style of native `input[type=radio]`.
 */
export function RadioGroup({
  label,
  options,
  value,
  onValueChange,
  orientation = 'row',
  name,
  disabled,
  className,
}: RadioGroupProps) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span id={id} className="text-sm font-medium text-text">
        {label}
      </span>
      <RadixRadioGroup.Root
        aria-labelledby={id}
        value={value}
        onValueChange={onValueChange}
        name={name}
        disabled={disabled}
        orientation={orientation === 'row' ? 'horizontal' : 'vertical'}
        className={cn(
          'flex',
          orientation === 'row' ? 'flex-wrap gap-x-5 gap-y-1' : 'flex-col gap-1',
        )}
      >
        {options.map((option) => {
          const itemId = `${id}-${option.value}`;
          return (
            // The whole row is the label: a click anywhere on it, the gap included, chooses it.
            <label
              key={option.value}
              htmlFor={itemId}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 pr-1 text-base text-text has-[:disabled]:cursor-not-allowed"
            >
              <RadixRadioGroup.Item
                id={itemId}
                value={option.value}
                disabled={option.disabled}
                className={`flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-border-strong bg-surface transition-[border-color,box-shadow] duration-150 hover:border-focus hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--mt-focus)_15%,transparent)] data-[state=checked]:border-chrome data-[state=checked]:hover:border-chrome disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${focusRing}`}
              >
                <RadixRadioGroup.Indicator className="block size-2.5 rounded-full bg-chrome" />
              </RadixRadioGroup.Item>
              {option.label}
            </label>
          );
        })}
      </RadixRadioGroup.Root>
    </div>
  );
}

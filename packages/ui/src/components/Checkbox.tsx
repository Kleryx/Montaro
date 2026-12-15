import { Checkbox as RadixCheckbox } from 'radix-ui';
import { type ComponentProps, useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface CheckboxProps extends Omit<ComponentProps<typeof RadixCheckbox.Root>, 'id'> {
  label: string;
}

export function Checkbox({ label, className, ...props }: CheckboxProps) {
  const id = useId();
  return (
    <div className={cn('flex min-h-11 items-center gap-3', className)}>
      <RadixCheckbox.Root
        id={id}
        className={`flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-[1.5px] border-border-strong transition-[background-color,border-color,box-shadow] duration-150 hover:border-focus hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--mt-focus)_15%,transparent)] data-[state=unchecked]:bg-surface data-[state=unchecked]:hover:bg-surface data-[state=checked]:border-on-chrome data-[state=checked]:bg-chrome data-[state=checked]:hover:bg-chrome disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${focusRing}`}
        {...props}
      >
        <RadixCheckbox.Indicator className="text-on-chrome" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path
              d="M3.5 8.4 6.6 11.4 12.5 4.8"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <label htmlFor={id} className="text-base text-text">
        {label}
      </label>
    </div>
  );
}

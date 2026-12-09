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
        className={`mt-ease flex size-6 items-center justify-center rounded-sm border-2 border-border-strong bg-surface data-[state=checked]:border-brand data-[state=checked]:bg-brand ${focusRing}`}
        {...props}
      >
        <RadixCheckbox.Indicator className="text-on-brand" aria-hidden="true">
          ✓
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <label htmlFor={id} className="text-base text-text">
        {label}
      </label>
    </div>
  );
}

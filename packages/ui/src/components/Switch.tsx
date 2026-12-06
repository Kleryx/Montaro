import { Switch as RadixSwitch } from 'radix-ui';
import { type ComponentProps, useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export interface SwitchProps extends Omit<ComponentProps<typeof RadixSwitch.Root>, 'id'> {
  label: string;
}

export function Switch({ label, className, ...props }: SwitchProps) {
  const id = useId();
  return (
    <div className={cn('flex min-h-11 items-center justify-between gap-3', className)}>
      <label htmlFor={id} className="text-base text-text">
        {label}
      </label>
      <RadixSwitch.Root
        id={id}
        className={`relative h-7 w-12 rounded-full border-2 border-border-strong bg-surface-muted data-[state=checked]:border-brand data-[state=checked]:bg-brand ${focusRing}`}
        {...props}
      >
        <RadixSwitch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-text transition-transform data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-on-brand" />
      </RadixSwitch.Root>
    </div>
  );
}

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
        className={`group relative h-7 w-[46px] shrink-0 cursor-pointer rounded-full bg-border-strong/60 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] transition-colors duration-200 hover:bg-border-strong/80 data-[state=checked]:bg-chrome data-[state=checked]:shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--mt-on-chrome)_55%,transparent)] data-[state=checked]:hover:bg-chrome disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${focusRing}`}
        {...props}
      >
        {/* The thumb springs across and stretches a little while pressed; a tick shows when on. */}
        <RadixSwitch.Thumb className="flex h-[22px] w-[22px] translate-x-[3px] items-center justify-center rounded-full bg-white text-chrome shadow-[0_1px_3px_rgba(0,0,0,0.25),0_0_0_0.5px_rgba(0,0,0,0.04)] transition-[translate,width] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:w-[26px] data-[state=checked]:translate-x-[21px] data-[state=checked]:bg-on-chrome data-[state=checked]:text-chrome group-active:data-[state=checked]:translate-x-[17px] motion-reduce:transition-none">
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            className="scale-50 opacity-0 transition-[opacity,scale] duration-200 group-data-[state=checked]:scale-100 group-data-[state=checked]:opacity-100 motion-reduce:transition-none"
          >
            <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </RadixSwitch.Thumb>
      </RadixSwitch.Root>
    </div>
  );
}

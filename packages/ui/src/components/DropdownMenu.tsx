import { DropdownMenu as RadixMenu } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';

export const DropdownMenu = RadixMenu.Root;
export const DropdownMenuTrigger = RadixMenu.Trigger;
export const DropdownMenuRadioGroup = RadixMenu.RadioGroup;

export function DropdownMenuContent({
  className,
  ...props
}: ComponentProps<typeof RadixMenu.Content>) {
  return (
    <RadixMenu.Portal>
      <RadixMenu.Content
        sideOffset={4}
        align="end"
        className={cn(
          'mt-pop z-50 min-w-48 rounded-lg border border-border bg-surface p-1 text-text shadow-raised',
          className,
        )}
        {...props}
      />
    </RadixMenu.Portal>
  );
}

const itemClass =
  'mt-ease flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-base outline-none data-[highlighted]:bg-surface-muted data-[disabled]:opacity-50';

export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof RadixMenu.Item>) {
  return <RadixMenu.Item className={cn(itemClass, className)} {...props} />;
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof RadixMenu.RadioItem>) {
  return (
    <RadixMenu.RadioItem className={cn(itemClass, 'pl-9', className)} {...props}>
      <RadixMenu.ItemIndicator className="absolute left-3" aria-hidden="true">
        ✓
      </RadixMenu.ItemIndicator>
      {children}
    </RadixMenu.RadioItem>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof RadixMenu.Label>) {
  return (
    <RadixMenu.Label className={cn('px-3 py-2 text-sm text-text-muted', className)} {...props} />
  );
}

import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export const buttonVariants = cva(
  `mt-press inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-4 text-base font-medium disabled:pointer-events-none disabled:opacity-50 ${focusRing}`,
  {
    variants: {
      variant: {
        primary: 'bg-brand text-on-brand hover:opacity-90',
        secondary: 'border-[1.5px] border-brand bg-transparent text-brand hover:bg-surface-muted',
        ghost: 'text-text hover:bg-surface-muted',
        danger: 'bg-critical-strong text-on-critical-strong hover:opacity-90',
        // Over the map: an opaque surface with a soft shadow, and the spruce primary next to it.
        glass: 'font-semibold',
        glassPrimary: 'mt-glass-primary',
      },
      size: { md: 'h-11', lg: 'h-12 px-6 text-lg', xl: 'h-[50px] px-6' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Render the child element (e.g. a link) with button styles. */
  asChild?: boolean;
  /** For the `glass` variant: what the button sits on. */
  tone?: GlassTone;
}

export function Button({
  className,
  variant,
  size,
  tone = 'auto',
  asChild = false,
  type,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot.Root : 'button';
  return (
    <Component
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(
        variant === 'glass' && glassClasses(tone),
        buttonVariants({ variant, size }),
        className,
      )}
      {...props}
    />
  );
}

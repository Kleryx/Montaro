import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export const buttonVariants = cva(
  `mt-press inline-flex min-h-11 min-w-11 items-center motion-reduce:transition-none motion-reduce:active:scale-100 justify-center gap-2 rounded-control px-4 active:scale-[0.97] text-base font-medium disabled:pointer-events-none disabled:opacity-50 ${focusRing}`,
  {
    variants: {
      variant: {
        primary: 'bg-brand text-on-brand hover:opacity-90 hover:shadow-card',
        secondary:
          'border-[1.5px] border-brand bg-transparent text-brand hover:bg-surface-muted hover:shadow-card',
        ghost: 'text-text hover:bg-surface-muted',
        danger: 'bg-critical-strong text-on-critical-strong hover:opacity-90 hover:shadow-card',
        // Colour accents (#683): the red, blue and yellow of trail markings and a livelier green.
        markRed: 'bg-mark-red text-on-mark-red hover:brightness-95 hover:shadow-card',
        markBlue: 'bg-mark-blue text-on-mark-blue hover:brightness-95 hover:shadow-card',
        markYellow: 'bg-mark-yellow text-on-mark-yellow hover:brightness-95 hover:shadow-card',
        markGreen: 'bg-mark-green text-on-mark-green hover:brightness-95 hover:shadow-card',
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
  /** An icon (decorative) shown before the text. */
  icon?: ReactNode;
}

export function Button({
  className,
  variant,
  size,
  tone = 'auto',
  asChild = false,
  type,
  icon,
  children,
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
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0">
          {icon}
        </span>
      ) : null}
      {asChild ? <Slot.Slottable>{children}</Slot.Slottable> : children}
    </Component>
  );
}

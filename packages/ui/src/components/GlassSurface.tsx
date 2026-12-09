import { cva } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { glassClasses, type GlassTone } from '../lib/glass';

export type { GlassTone } from '../lib/glass';

const surface = cva('', {
  variants: {
    variant: {
      // Floating controls (search, buttons, navigation).
      control: 'rounded-control',
      // Sheets and trail cards.
      sheet: 'mt-glass-sheet rounded-md',
    },
  },
  defaultVariants: { variant: 'control' },
});

export interface GlassSurfaceProps extends ComponentProps<'div'> {
  tone?: GlassTone;
  variant?: 'control' | 'sheet';
  /** Render the child element with the floating surface. */
  asChild?: boolean;
}

/** An opaque surface that floats over the map (no glass since #604; the name stays). */
export function GlassSurface({
  tone = 'auto',
  variant = 'control',
  asChild = false,
  className,
  ...props
}: GlassSurfaceProps) {
  const Component = asChild ? Slot.Root : 'div';
  return (
    <Component
      data-glass-variant={variant}
      className={cn(glassClasses(tone), surface({ variant }), className)}
      {...props}
    />
  );
}

import { cva } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '../lib/cn';
import { glassClasses, type GlassTone } from '../lib/glass';

export type { GlassTone } from '../lib/glass';

const surface = cva('', {
  variants: {
    variant: {
      // Floating controls (search, buttons, navigation): a pill with no long text on it.
      control: 'rounded-full',
      // Sheets and trail cards: a tinted glass that can carry longer text.
      sheet: 'mt-glass-sheet rounded-2xl',
    },
  },
  defaultVariants: { variant: 'control' },
});

export interface GlassSurfaceProps extends ComponentProps<'div'> {
  tone?: GlassTone;
  variant?: 'control' | 'sheet';
  /** Render the child element with the glass material. */
  asChild?: boolean;
}

/** A clear glass sheet that floats over the map. */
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

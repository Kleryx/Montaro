import type { ComponentProps, ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  /** Accessible name; icon buttons have no visible text. */
  label: string;
  icon: ReactNode;
  /** `glass`: a 48 × 48 opaque map control. */
  variant?: 'plain' | 'glass';
  tone?: GlassTone;
}

export function IconButton({
  label,
  icon,
  className,
  variant = 'plain',
  tone = 'auto',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        `mt-press inline-flex size-11 items-center justify-center rounded-control hover:shadow-card active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:opacity-50 ${focusRing}`,
        variant === 'glass' ? `${glassClasses(tone)} size-12` : 'text-text hover:bg-surface-muted',
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </button>
  );
}

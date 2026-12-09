import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

const tones = {
  neutral: 'border border-border-strong bg-surface text-text',
  brand: 'bg-brand text-on-brand',
  accent: 'bg-accent text-on-accent',
  warning: 'bg-warning text-on-warning',
  critical: 'bg-critical-strong text-on-critical-strong',
} as const;

export interface BadgeProps {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      data-tone={tone}
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

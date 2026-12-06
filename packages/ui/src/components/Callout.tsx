import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { CriticalIcon, InfoIcon, WarningIcon } from './icons';

const variants = {
  info: {
    icon: InfoIcon,
    className: 'border-border-strong bg-surface text-text',
    iconClass: 'text-brand-secondary',
  },
  warning: {
    icon: WarningIcon,
    className: 'border-warning bg-surface text-text',
    iconClass: 'text-warning-text',
  },
  critical: {
    icon: CriticalIcon,
    className: 'border-critical bg-surface text-text',
    iconClass: 'text-critical-text',
  },
} as const;

export interface CalloutProps {
  variant?: keyof typeof variants;
  /** Always shown: the variant is never conveyed by colour alone. */
  title: string;
  children?: ReactNode;
  className?: string;
}

export function Callout({ variant = 'info', title, children, className }: CalloutProps) {
  const { icon: Icon, className: tone, iconClass } = variants[variant];
  return (
    <div
      role={variant === 'critical' ? 'alert' : 'note'}
      data-variant={variant}
      className={cn('flex gap-3 rounded-md border-l-4 p-4', tone, className)}
    >
      <span className={cn('mt-0.5 shrink-0', iconClass)}>
        <Icon />
      </span>
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {children ? <div className="text-sm">{children}</div> : null}
      </div>
    </div>
  );
}

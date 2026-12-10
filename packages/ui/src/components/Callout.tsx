import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { CriticalIcon, InfoIcon, WarningIcon } from './icons';

function SuccessIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      data-icon="success"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

// Each tone has its own icon shape (circle "i", triangle, octagon, check), so the tone never
// depends on colour alone. The card has a soft tinted background and a thin full border; there is
// no thick side border (#726).
const variants = {
  info: {
    icon: InfoIcon,
    className: 'border-border bg-surface-muted',
    iconClass: 'bg-brand-secondary text-surface',
  },
  warning: {
    icon: WarningIcon,
    className: 'border-warning/40 bg-warning/10',
    iconClass: 'bg-warning text-on-warning',
  },
  critical: {
    icon: CriticalIcon,
    className: 'border-critical/40 bg-critical/10',
    iconClass: 'bg-critical-strong text-on-critical-strong',
  },
  success: {
    icon: SuccessIcon,
    className: 'border-mark-green/40 bg-mark-green/10',
    iconClass: 'bg-mark-green text-on-mark-green',
  },
} as const;

export interface CalloutProps {
  variant?: keyof typeof variants;
  /** Short heading. The tone is always shown by the icon shape too, never by colour alone. */
  title?: string;
  children?: ReactNode;
  className?: string;
}

export function Callout({ variant = 'info', title, children, className }: CalloutProps) {
  const { icon: Icon, className: tone, iconClass } = variants[variant];
  return (
    <div
      role={variant === 'critical' ? 'alert' : 'note'}
      data-variant={variant}
      className={cn('flex gap-3 rounded-lg border p-4 text-text', tone, className)}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full [&>svg]:size-5',
          iconClass,
        )}
      >
        <Icon />
      </span>
      <div className="min-w-0 flex-1 space-y-1 self-center">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-sm">{children}</div> : null}
      </div>
    </div>
  );
}

import { Toast as RadixToast } from 'radix-ui';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export function ToastProvider({ children, label }: { children: ReactNode; label: string }) {
  return (
    <RadixToast.Provider label={label} swipeDirection="down">
      {children}
      <RadixToast.Viewport className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 p-4 outline-none md:right-0 md:left-auto md:w-96" />
    </RadixToast.Provider>
  );
}

export interface ToastProps {
  title: string;
  description?: string;
  variant?: 'info' | 'critical';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  closeLabel: string;
}

export function Toast({
  title,
  description,
  variant = 'info',
  open,
  onOpenChange,
  closeLabel,
}: ToastProps) {
  return (
    <RadixToast.Root
      open={open}
      onOpenChange={onOpenChange}
      type={variant === 'critical' ? 'foreground' : 'background'}
      className={cn(
        'mt-pop flex items-start gap-3 rounded-card border bg-surface p-4 text-text shadow-raised',
        variant === 'critical' ? 'border-critical' : 'border-border-strong',
      )}
    >
      <div className="flex-1 space-y-1">
        <RadixToast.Title className="font-semibold">{title}</RadixToast.Title>
        {description ? (
          <RadixToast.Description className="text-sm">{description}</RadixToast.Description>
        ) : null}
      </div>
      <RadixToast.Close
        aria-label={closeLabel}
        className={`mt-ease inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-muted ${focusRing}`}
      >
        <span aria-hidden="true">✕</span>
      </RadixToast.Close>
    </RadixToast.Root>
  );
}

import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';

import { focusRing } from '../lib/focus';

export interface DialogProps {
  title: string;
  description?: string;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  closeLabel: string;
  children?: ReactNode;
}

export function Dialog({
  title,
  description,
  trigger,
  closeLabel,
  children,
  ...props
}: DialogProps) {
  return (
    <RadixDialog.Root {...props}>
      {trigger ? <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger> : null}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <RadixDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 mt-pop rounded-card bg-surface p-6 text-text shadow-xl">
          <div className="flex items-start justify-between gap-4">
            <RadixDialog.Title className="text-xl font-semibold">{title}</RadixDialog.Title>
            <RadixDialog.Close
              aria-label={closeLabel}
              className={`mt-ease -m-2 inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-muted ${focusRing}`}
            >
              <span aria-hidden="true">✕</span>
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="mt-2 text-text-muted">
              {description}
            </RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          )}
          <div className="mt-4">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

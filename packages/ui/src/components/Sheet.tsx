import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';

export const SHEET_SNAPS = [25, 50, 90] as const;
export type SheetSnap = (typeof SHEET_SNAPS)[number];

const heights: Record<SheetSnap, string> = { 25: 'h-[25dvh]', 50: 'h-[50dvh]', 90: 'h-[90dvh]' };

export interface SheetProps {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Height on small screens, as a percentage of the viewport. */
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  expandLabel: string;
  collapseLabel: string;
  closeLabel: string;
  children?: ReactNode;
  /** Keep the map behind usable (no overlay, no focus trap). */
  modal?: boolean;
}

/** Bottom sheet with 25% / 50% / 90% steps on small screens; a side panel from 768 px up. */
export function Sheet({
  title,
  open,
  onOpenChange,
  snap,
  onSnapChange,
  expandLabel,
  collapseLabel,
  closeLabel,
  children,
  modal = false,
}: SheetProps) {
  const index = SHEET_SNAPS.indexOf(snap);
  const next = SHEET_SNAPS[index + 1];
  const previous = index > 0 ? SHEET_SNAPS[index - 1] : undefined;
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <RadixDialog.Portal>
        <RadixDialog.Content
          data-snap={snap}
          onInteractOutside={(event) => {
            if (!modal) event.preventDefault();
          }}
          className={cn(
            'fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-lg border-t border-border bg-surface text-text shadow-xl transition-[height] md:top-0 md:right-auto md:h-auto md:w-96 md:rounded-none md:border-t-0 md:border-r',
            heights[snap],
          )}
        >
          <div className="flex items-center gap-2 px-4 pt-2">
            <RadixDialog.Title className="flex-1 text-lg font-semibold">{title}</RadixDialog.Title>
            <div className="flex md:hidden">
              {previous ? (
                <button
                  type="button"
                  aria-label={collapseLabel}
                  onClick={() => onSnapChange(previous)}
                  className={`inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted ${focusRing}`}
                >
                  <span aria-hidden="true">▾</span>
                </button>
              ) : null}
              {next ? (
                <button
                  type="button"
                  aria-label={expandLabel}
                  onClick={() => onSnapChange(next)}
                  className={`inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted ${focusRing}`}
                >
                  <span aria-hidden="true">▴</span>
                </button>
              ) : null}
            </div>
            <RadixDialog.Close
              aria-label={closeLabel}
              className={`inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-muted ${focusRing}`}
            >
              <span aria-hidden="true">✕</span>
            </RadixDialog.Close>
          </div>
          <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

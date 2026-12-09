'use client';

import { Dialog as RadixDialog } from 'radix-ui';
import { createContext, useContext, type ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export const SHEET_SNAPS = [25, 50, 90] as const;
export type SheetSnap = (typeof SHEET_SNAPS)[number];

const heights: Record<SheetSnap, string> = { 25: 'h-[25dvh]', 50: 'h-[50dvh]', 90: 'h-[90dvh]' };

/**
 * Position classes for the sheets below a provider, per variant. They are merged after the
 * built-in position (the later one wins), so a page can place sheets between its own bars.
 */
export interface SheetPlacement {
  solid?: string;
  glass?: string;
}

const SheetPlacementContext = createContext<SheetPlacement | undefined>(undefined);

export const SheetPlacementProvider = SheetPlacementContext.Provider;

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
  /** `glass`: an opaque card that floats over the map, with a soft shadow. */
  variant?: 'solid' | 'glass';
  tone?: GlassTone;
  /** Extra position classes (e.g. `md:top-[56px]`), merged after the built-in ones. Optional. */
  placementClassName?: string;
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
  variant = 'solid',
  tone = 'auto',
  placementClassName,
}: SheetProps) {
  const glass = variant === 'glass';
  const placement = useContext(SheetPlacementContext)?.[glass ? 'glass' : 'solid'];
  const control = cn(
    `mt-press inline-flex size-11 items-center justify-center rounded-control ${focusRing}`,
    glass ? 'mt-glass-tile' : 'hover:bg-surface-muted',
  );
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
          data-glass-variant={glass ? 'sheet' : undefined}
          className={cn(
            'fixed z-20 flex flex-col transition-[height] md:right-auto md:h-auto md:w-96',
            glass
              ? `${glassClasses(tone)} mt-glass-sheet left-3 right-3 bottom-3 rounded-md md:top-3 md:left-3`
              : 'inset-x-0 bottom-0 rounded-t-lg border-t border-border bg-surface text-text shadow-xl md:top-0 md:rounded-none md:border-t-0 md:border-r',
            heights[snap],
            placement,
            placementClassName,
          )}
        >
          <div className={cn('flex items-center gap-2 pt-2', glass ? 'px-[18px]' : 'px-4')}>
            <RadixDialog.Title className="flex-1 text-lg font-semibold tracking-[-0.02em]">
              {title}
            </RadixDialog.Title>
            <div className="flex md:hidden">
              {previous ? (
                <button
                  type="button"
                  aria-label={collapseLabel}
                  onClick={() => onSnapChange(previous)}
                  className={control}
                >
                  <span aria-hidden="true">▾</span>
                </button>
              ) : null}
              {next ? (
                <button
                  type="button"
                  aria-label={expandLabel}
                  onClick={() => onSnapChange(next)}
                  className={control}
                >
                  <span aria-hidden="true">▴</span>
                </button>
              ) : null}
            </div>
            <RadixDialog.Close aria-label={closeLabel} className={control}>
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

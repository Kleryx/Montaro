'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Legend } from './Legend';
import { useSharedLayerChoices } from './LayerChoicesProvider';

/**
 * The legend button for the white map-button column (`MapView glass` `controls`, #624) and its
 * opaque panel: to the left of the column from 768 px, at the bottom above the navigation on
 * phones, in a portal so it sits above the trail list. Escape and the close button shut it; the focus goes back to the button.
 * A click outside the panel (another map button included) shuts it too (#722).
 */
export function LegendButton({
  open: controlledOpen,
  onOpenChange,
}: {
  /** The page can own the state, to close the legend when another panel opens (#696). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const t = useTranslations('map-layers');
  const layers = useSharedLayerChoices();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (value: boolean) => {
    setOwnOpen(value);
    onOpenChange?.(value);
  };
  const panelId = useId();
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    titleRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // The legend's own button toggles it, so it does not count as outside.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
    // `setOpen` only calls state setters, so it does not need to be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('legend.open')}
        title={t('legend.open')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
        className={`mt-press inline-flex size-12 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
          open ? 'bg-brand text-on-brand' : 'text-text hover:bg-surface-muted'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="4" height="4" rx="0.5" />
          <rect x="3" y="10" width="4" height="4" rx="0.5" />
          <rect x="3" y="16" width="4" height="4" rx="0.5" />
          <path d="M10 6h11M10 12h11M10 18h11" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-labelledby={titleId}
              className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 flex max-h-[60dvh] flex-col rounded-control bg-surface text-text shadow-raised md:inset-x-auto md:top-[68px] md:right-[76px] md:bottom-auto md:max-h-[calc(100dvh-144px)] md:w-80"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border py-1 pr-1 pl-4">
                <h2
                  ref={titleRef}
                  id={titleId}
                  tabIndex={-1}
                  className="text-base font-semibold outline-none"
                >
                  {t('legend.title')}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label={t('legend.close')}
                  className="inline-flex size-11 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <div className="overflow-y-auto p-4">
                <Legend activeGroups={layers.activeGroups} poiCategories={layers.shownPoiCategories} />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

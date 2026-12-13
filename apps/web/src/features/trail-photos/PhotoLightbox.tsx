'use client';

import { Button, Dialog } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';

import type { Photo } from './api';
import { FramedPhoto } from './PhotoImage';
import { PhotoCredit } from './PhotoCredit';

export interface PhotoLightboxProps {
  photos: Photo[];
  /** Index in `photos` of the open photo, or `null` when closed. Omit it to drive the viewer with `initialPhotoId`. */
  index?: number | null;
  /** Opens the viewer on the photo with this id (when `index` is not given); `null` keeps it closed. */
  initialPhotoId?: string | null;
  onIndexChange: (index: number | null) => void;
  /** Alternative text of a photo with neither alt text nor caption. */
  fallbackAlt?: string;
  /**
   * `dialog` (default): centred modal window. `panel`: a larger, non-modal window at the side of
   * the screen (a panel at the bottom on phones) that leaves the map usable behind it.
   */
  presentation?: 'dialog' | 'panel';
}

/**
 * Full-size viewer: arrow keys move between photos, Escape closes; caption and the date the photo
 * was taken. Author and licence are only behind the "i" in the corner of the photo.
 */
export function PhotoLightbox({
  photos,
  index: controlledIndex,
  initialPhotoId = null,
  onIndexChange: notifyIndexChange,
  fallbackAlt,
  presentation = 'dialog',
}: PhotoLightboxProps) {
  const t = useTranslations('photos');
  // Without `index`, the viewer keeps its own position, starting at `initialPhotoId`.
  const [ownIndex, setOwnIndex] = useState<number | null>(null);
  const [seenId, setSeenId] = useState<string | null>(null);
  if (controlledIndex === undefined && initialPhotoId !== seenId) {
    setSeenId(initialPhotoId);
    const start = initialPhotoId === null ? -1 : photos.findIndex((p) => p.id === initialPhotoId);
    setOwnIndex(start === -1 ? null : start);
  }
  const index = controlledIndex === undefined ? ownIndex : controlledIndex;
  const onIndexChange = useCallback(
    (next: number | null) => {
      if (controlledIndex === undefined) setOwnIndex(next);
      notifyIndexChange(next);
    },
    [controlledIndex, notifyIndexChange],
  );
  const format = useFormatter();
  // The photo stays rendered while the dialog closes, so focus can go back to the thumbnail.
  const shown = useRef<number>(0);
  if (index !== null) shown.current = index;
  const current = index ?? shown.current;
  const photo = photos[current];
  const last = photos.length - 1;
  const open = index !== null && photo !== undefined;
  const panel = presentation === 'panel';
  const panelRef = useRef<HTMLElement>(null);

  // The panel is not modal: focus moves into it when it opens and goes back when it closes.
  useEffect(() => {
    if (!open || !panel) return;
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, [open, panel]);

  useEffect(() => {
    // In the panel the keys only work with focus inside it, so the map keeps its own arrow keys.
    if (!open || panel) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'ArrowRight' && current < last) onIndexChange(current + 1);
      if (event.key === 'ArrowLeft' && current > 0) onIndexChange(current - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, panel, current, last, onIndexChange]);

  if (!photo) return null;
  const date = photo.taken_at;

  if (panel) {
    if (!open) return null;
    const onPanelKey = (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onIndexChange(null);
      }
      if (event.key === 'ArrowRight' && current < last) onIndexChange(current + 1);
      if (event.key === 'ArrowLeft' && current > 0) onIndexChange(current - 1);
    };
    const arrow =
      'size-14 min-h-14 min-w-14 px-0 text-4xl leading-none sm:size-16 sm:min-h-16 sm:min-w-16';
    return (
      <section
        ref={panelRef}
        role="dialog"
        aria-label={t('lightbox.title', { index: current + 1, total: photos.length })}
        tabIndex={-1}
        onKeyDown={onPanelKey}
        className="fixed inset-x-2 bottom-2 z-40 flex max-h-[58dvh] flex-col gap-2 overflow-hidden rounded-card bg-surface p-3 text-text shadow-xl outline-none md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:max-h-none md:w-[26rem] md:p-4 lg:w-[30rem]"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            {t('lightbox.title', { index: current + 1, total: photos.length })}
          </h2>
          <Button
            type="button"
            variant="ghost"
            className="-m-1 size-11 rounded-full px-0"
            onClick={() => onIndexChange(null)}
          >
            <span aria-hidden="true">✕</span>
            <span className="sr-only">{t('lightbox.close')}</span>
          </Button>
        </div>
        <figure className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="relative min-h-[28dvh] flex-1 md:min-h-0">
            <FramedPhoto
              photo={photo}
              variant="large"
              fit="contain"
              sizes="(min-width: 1024px) 30rem, (min-width: 768px) 26rem, 95vw"
              fallbackAlt={fallbackAlt}
              className="h-full w-full !bg-transparent"
            />
            <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
          </div>
          <figcaption
            className="flex max-h-20 flex-col gap-1 overflow-y-auto"
            tabIndex={photo.caption ? 0 : undefined}
          >
            {photo.caption ? <span className="font-medium">{photo.caption}</span> : null}
            {date ? (
              <span className="text-sm text-text-muted">
                <time dateTime={date}>
                  {format.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'UTC' })}
                </time>
              </span>
            ) : null}
          </figcaption>
        </figure>
        <div className="flex items-center justify-between gap-3">
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              className={arrow}
              disabled={current === 0}
              onClick={() => onIndexChange(current - 1)}
            >
              <span aria-hidden="true">‹</span>
              <span className="sr-only">{t('lightbox.previous')}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className={arrow}
              disabled={current === last}
              onClick={() => onIndexChange(current + 1)}
            >
              <span aria-hidden="true">›</span>
              <span className="sr-only">{t('lightbox.next')}</span>
            </Button>
          </div>
          <FlagButton target={{ type: 'photo', id: photo.id }} />
        </div>
      </section>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onIndexChange(null);
      }}
      title={t('lightbox.title', { index: current + 1, total: photos.length })}
      closeLabel={t('lightbox.close')}
    >
      <figure className="flex flex-col gap-3">
        <div className="relative">
          <FramedPhoto
            photo={photo}
            variant="large"
            fit="contain"
            sizes="(min-width: 640px) 32rem, 90vw"
            fallbackAlt={fallbackAlt}
            className="h-[60dvh] w-full rounded-md"
          />
          <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
        </div>
        {/* Fixed height: a long caption scrolls here instead of pushing the photo and the buttons. */}
        <figcaption
          className="flex h-28 flex-col gap-1 overflow-y-auto"
          tabIndex={photo.caption ? 0 : undefined}
        >
          {photo.caption ? <span className="font-medium">{photo.caption}</span> : null}
          {date ? (
            <span className="text-sm text-text-muted">
              <time dateTime={date}>
                {format.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'UTC' })}
              </time>
            </span>
          ) : null}
        </figcaption>
      </figure>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3">
          <Button
            type="button"
            variant="secondary"
            disabled={current === 0}
            onClick={() => onIndexChange(current - 1)}
          >
            <span aria-hidden="true">‹</span>
            <span className="sr-only">{t('lightbox.previous')}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={current === last}
            onClick={() => onIndexChange(current + 1)}
          >
            <span aria-hidden="true">›</span>
            <span className="sr-only">{t('lightbox.next')}</span>
          </Button>
        </div>
        <FlagButton target={{ type: 'photo', id: photo.id }} />
      </div>
    </Dialog>
  );
}

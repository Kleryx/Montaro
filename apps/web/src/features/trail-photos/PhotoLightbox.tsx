'use client';

import { Button, Dialog } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';

import type { Photo } from './api';
import { PhotoImage } from './PhotoImage';

export interface PhotoLightboxProps {
  photos: Photo[];
  /** Index in `photos` of the open photo, or `null` when closed. Omit it to drive the viewer with `initialPhotoId`. */
  index?: number | null;
  /** Opens the viewer on the photo with this id (when `index` is not given); `null` keeps it closed. */
  initialPhotoId?: string | null;
  onIndexChange: (index: number | null) => void;
}

/** Full-size viewer: arrow keys move between photos, Escape closes; caption, author and date. */
export function PhotoLightbox({
  photos,
  index: controlledIndex,
  initialPhotoId = null,
  onIndexChange: notifyIndexChange,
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

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'ArrowRight' && current < last) onIndexChange(current + 1);
      if (event.key === 'ArrowLeft' && current > 0) onIndexChange(current - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, current, last, onIndexChange]);

  if (!photo) return null;
  const date = photo.taken_at ?? photo.created_at;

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
        <PhotoImage
          photo={photo}
          sizes="(min-width: 640px) 32rem, 90vw"
          className="max-h-[60dvh] w-full rounded-md object-contain"
        />
        <figcaption className="flex flex-col gap-1">
          {photo.caption ? <span className="font-medium">{photo.caption}</span> : null}
          <span className="text-sm text-text-muted">
            {t('lightbox.author', { name: photo.author.display_name })}
            {' · '}
            <time dateTime={date}>
              {format.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'UTC' })}
            </time>
          </span>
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

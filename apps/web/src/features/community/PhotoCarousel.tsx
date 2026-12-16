'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { PhotoLightbox } from '@/features/trail-photos/PhotoLightbox';

import type { Author, PostPhoto } from './schemas';
import { PlaceLine, toLightboxPhoto } from './shared';

const DOUBLE_TAP_MS = 280;

function Heart({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M12 21s-8-5.2-8-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8 2.8C20 15.8 12 21 12 21z" />
    </svg>
  );
}

/**
 * The photos of a post, as on Instagram: swipe on a phone (scroll snap), dots for the position,
 * a double tap for a reaction, a single tap for the full-size viewer with the strip of thumbnails.
 * The place of the photo in view is always shown under it.
 */
export function PhotoCarousel({
  photos,
  author,
  onDoubleTap,
  fallbackAlt,
}: {
  photos: PostPhoto[];
  author: Author;
  /** Double tap or double click on a photo. */
  onDoubleTap: () => void;
  fallbackAlt: string;
}) {
  const t = useTranslations('community');
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [burst, setBurst] = useState(false);
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Only photos with files can open in the viewer; its index is not the carousel's.
  const viewable = useMemo(
    () => photos.filter((p) => p.urls !== null).map((p) => toLightboxPhoto(p, author)),
    [photos, author],
  );

  useEffect(
    () => () => {
      if (tap.current) clearTimeout(tap.current);
    },
    [],
  );

  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(false), 700);
    return () => clearTimeout(timer);
  }, [burst]);

  function openViewer(photo: PostPhoto) {
    const at = viewable.findIndex((item) => item.id === photo.id);
    if (at !== -1) setLightbox(at);
  }

  function onTap(photo: PostPhoto, detail: number) {
    // Enter or Space on the button (detail 0) has no "second tap": it opens at once.
    if (detail === 0) return openViewer(photo);
    if (tap.current) {
      clearTimeout(tap.current);
      tap.current = null;
      setBurst(true);
      onDoubleTap();
      return;
    }
    tap.current = setTimeout(() => {
      tap.current = null;
      openViewer(photo);
    }, DOUBLE_TAP_MS);
  }

  function goTo(index: number) {
    const el = track.current;
    if (!el) return;
    const clamped = Math.min(Math.max(index, 0), photos.length - 1);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: clamped * el.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }

  const shown = photos[current] ?? photos[0];
  if (!shown) return null;
  const many = photos.length > 1;

  return (
    <div className="flex flex-col gap-2">
      <div className="group relative mx-3 overflow-hidden rounded-2xl bg-surface-muted sm:mx-4">
        <div
          ref={track}
          role="group"
          aria-roledescription="carousel"
          aria-label={t('carousel.label', { count: photos.length })}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth > 0) setCurrent(Math.round(el.scrollLeft / el.clientWidth));
          }}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              role="group"
              aria-roledescription="slide"
              aria-label={t('carousel.slide', { index: index + 1, total: photos.length })}
              className="aspect-square w-full shrink-0 snap-center sm:aspect-[4/3]"
            >
              {photo.urls ? (
                <button
                  type="button"
                  onClick={(event) => onTap(photo, event.detail)}
                  className="block size-full cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                  aria-label={t('carousel.open', { index: index + 1, total: photos.length })}
                >
                  <img
                    src={photo.urls.medium_1024}
                    srcSet={`${photo.urls.thumb_400} 400w, ${photo.urls.medium_1024} 1024w, ${photo.urls.large_2048} 2048w`}
                    sizes="(min-width: 768px) 40rem, 100vw"
                    alt={photo.alt_text || photo.caption || fallbackAlt}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    draggable={false}
                    className="size-full object-cover transition-opacity duration-300 select-none motion-reduce:transition-none"
                  />
                </button>
              ) : (
                <div className="flex size-full items-center justify-center p-6 text-center text-sm text-text-muted">
                  {t(`photoStatus.${photo.status}`)}
                </div>
              )}
            </div>
          ))}
        </div>

        {burst ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center text-white drop-shadow-lg"
          >
            <Heart className="size-24 motion-safe:animate-ping motion-reduce:opacity-90" />
          </span>
        ) : null}

        {many ? (
          <>
            <span
              aria-hidden="true"
              className="absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-white"
            >
              {current + 1}/{photos.length}
            </span>
            {(['prev', 'next'] as const).map((side) => {
              const back = side === 'prev';
              if (back ? current === 0 : current === photos.length - 1) return null;
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => goTo(current + (back ? -1 : 1))}
                  className={`mt-press absolute top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-text shadow-md hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus md:flex md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 ${back ? 'left-2' : 'right-2'}`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="size-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
                  </svg>
                  <span className="sr-only">{back ? t('carousel.previous') : t('carousel.next')}</span>
                </button>
              );
            })}
          </>
        ) : null}
      </div>

      {many ? (
        <div className="flex justify-center gap-1.5" role="group" aria-label={t('carousel.position')}>
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              aria-current={index === current ? 'true' : undefined}
              aria-label={t('carousel.slide', { index: index + 1, total: photos.length })}
              onClick={() => goTo(index)}
              // 24 px target around a 8 px dot.
              className="group/dot flex size-6 items-center justify-center"
            >
              <span
                className={`block rounded-full transition-all motion-reduce:transition-none ${index === current ? 'h-2 w-5 bg-brand' : 'size-1.5 bg-border-strong group-hover/dot:bg-text-muted'}`}
              />
            </button>
          ))}
        </div>
      ) : null}

      {shown.caption || shown.place ? (
        <div className="flex flex-col gap-1 px-4 sm:px-5">
          {shown.caption ? <p className="text-sm break-words">{shown.caption}</p> : null}
          {shown.place ? <PlaceLine place={shown.place} /> : null}
        </div>
      ) : null}

      <PhotoLightbox
        photos={viewable}
        index={lightbox}
        onIndexChange={setLightbox}
        fallbackAlt={fallbackAlt}
      />
    </div>
  );
}

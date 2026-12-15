'use client';

import { Button, Dialog } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';


import type { Photo } from './api';
import { FramedPhoto, photoDescription } from './PhotoImage';
import { PhotoCredit } from './PhotoCredit';

/** A chevron drawn as an icon, so both arrows sit centred and the same size (a text ‹ › does not). */
function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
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
      <path d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  );
}

/** Expand and shrink icons for the full-screen button. */
function ExpandIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={
          expanded
            ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
            : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
        }
      />
    </svg>
  );
}

/** Where the small window opens: a point on screen (the photo's pin) and the area it must stay in. */
export interface PhotoPopoverAnchor {
  /** The pin's point on screen, in viewport pixels. */
  x: number;
  y: number;
  /** Free space to leave above the point (the pin's height) and below it. */
  above: number;
  below: number;
  /** The visible map, in viewport pixels: the window stays inside it. */
  area: { top: number; right: number; bottom: number; left: number };
}

const POPOVER_WIDTH = 288;
const POPOVER_GAP = 8;

/** True on narrow screens (phones), where the photo opens on the whole screen. */
function useNarrowScreen() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return narrow;
}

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
   * the screen (a panel at the bottom on phones) that leaves the map usable behind it. `popover`: a
   * small window above the photo's pin (`anchor`), below it when there is no room; on phones the photo
   * opens on the whole screen. Both `panel` and `popover` have a button for a full-screen view.
   */
  presentation?: 'dialog' | 'panel' | 'popover';
  /** For `popover`: the pin the window points at. */
  anchor?: PhotoPopoverAnchor | null;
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
  anchor = null,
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
  const narrow = useNarrowScreen();
  const [expanded, setExpanded] = useState(false);
  if (!open && expanded) setExpanded(false);
  const popover = presentation === 'popover';
  const panel = presentation === 'panel' || popover;
  const fullScreen = panel && (expanded || (popover && narrow));
  const panelRef = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; tip: number; below: boolean } | null>(
    null,
  );

  // The panel is not modal: focus moves into it when it opens and goes back when it closes.
  useEffect(() => {
    if (!open || !panel) return;
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, [open, panel]);

  // Going in or out of full screen swaps the window: focus follows it.
  useEffect(() => {
    if (open && panel) panelRef.current?.focus({ preventScroll: true });
  }, [open, panel, fullScreen]);

  // The small window sits above the pin, or below it when there is no room above; it never leaves the map.
  useLayoutEffect(() => {
    if (!open || !popover || fullScreen || !anchor || !panelRef.current) {
      setPlace(null);
      return;
    }
    const height = panelRef.current.offsetHeight;
    const { area } = anchor;
    const topAbove = anchor.y - anchor.above - POPOVER_GAP - height;
    const below = topAbove < area.top + POPOVER_GAP && anchor.y + anchor.below + POPOVER_GAP + height <= area.bottom;
    const top = below ? anchor.y + anchor.below + POPOVER_GAP : Math.max(area.top + POPOVER_GAP, topAbove);
    const left = Math.min(
      Math.max(anchor.x - POPOVER_WIDTH / 2, area.left + POPOVER_GAP),
      area.right - POPOVER_WIDTH - POPOVER_GAP,
    );
    const tip = Math.min(Math.max(anchor.x - left, 16), POPOVER_WIDTH - 16);
    setPlace((old) =>
      old && old.top === top && old.left === left && old.tip === tip && old.below === below
        ? old
        : { top, left, tip, below },
    );
  });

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

  // The strip of thumbnails (dialog and full screen; not the small popover or side panel) keeps the open photo in the middle of the row.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    if (!open || (panel && !fullScreen) || !strip) return;
    const item = strip.querySelector<HTMLElement>('[aria-current="true"]');
    if (!item) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({
      left: item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2,
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [open, panel, fullScreen, current]);

  const thumbnailStrip = (dark: boolean) => (
    <div
      ref={stripRef}
      className={`flex gap-2 overflow-x-auto px-1 py-1 ${dark ? 'mx-auto w-full max-w-3xl px-4' : 'mt-3'}`}
      role="group"
      aria-label={t('gallery.title')}
    >
      {photos.map((item, position) => {
        const active = position === current;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? 'true' : undefined}
            aria-label={t('gallery.open', {
              description: photoDescription(item, fallbackAlt ?? t('gallery.noDescription')),
            })}
            onClick={() => onIndexChange(position)}
            className={`relative size-16 min-h-11 min-w-11 shrink-0 overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              dark ? 'ring-white focus-visible:ring-white focus-visible:ring-offset-black' : 'ring-brand'
            } ${active ? 'ring-2 ring-offset-2' : 'opacity-60 hover:opacity-100'}`}
          >
            <FramedPhoto
              photo={item}
              variant="thumb"
              fit="cover"
              sizes="64px"
              fallbackAlt={fallbackAlt}
              className="h-full w-full"
            />
          </button>
        );
      })}
    </div>
  );

  if (!photo) return null;
  const date = photo.taken_at;

  if (panel) {
    if (!open) return null;
    const onPanelKey = (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        // Escape leaves full screen first (on a wide screen), then closes the photo.
        if (expanded && !(popover && narrow)) setExpanded(false);
        else onIndexChange(null);
      }
      if (event.key === 'ArrowRight' && current < last) onIndexChange(current + 1);
      if (event.key === 'ArrowLeft' && current > 0) onIndexChange(current - 1);
    };
    const title = t('lightbox.title', { index: current + 1, total: photos.length });
    const caption = (
      <>
        {photo.caption ? <span className="font-medium">{photo.caption}</span> : null}
        {date ? (
          <span className={fullScreen ? 'text-sm text-white/70' : 'text-sm text-text-muted'}>
            <time dateTime={date}>
              {format.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'UTC' })}
            </time>
          </span>
        ) : null}
      </>
    );
    // On phones the popover is already full screen: there is nothing to shrink back to.
    const expandButton =
      popover && narrow ? null : (
        <Button
          type="button"
          variant="ghost"
          className={`size-9 min-h-9 min-w-9 rounded-full px-0 ${fullScreen ? 'text-white hover:bg-white/15' : ''}`}
          aria-pressed={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <ExpandIcon expanded={expanded} />
          <span className="sr-only">{expanded ? t('lightbox.exitFullScreen') : t('lightbox.fullScreen')}</span>
        </Button>
      );
    const closeButton = (
      <Button
        type="button"
        variant="ghost"
        className={`size-9 min-h-9 min-w-9 rounded-full px-0 ${fullScreen ? 'text-white hover:bg-white/15' : ''}`}
        onClick={() => onIndexChange(null)}
      >
        <span aria-hidden="true">✕</span>
        <span className="sr-only">{t('lightbox.close')}</span>
      </Button>
    );
    const arrows = (size: string, dark: boolean) => (
      <div className="flex gap-2">
        {(['left', 'right'] as const).map((direction) => {
          const back = direction === 'left';
          return (
            <Button
              key={direction}
              type="button"
              variant={dark ? 'ghost' : 'secondary'}
              className={`${size} px-0 ${dark ? 'bg-white/10 text-white hover:bg-white/20 disabled:opacity-30' : ''}`}
              disabled={back ? current === 0 : current === last}
              onClick={() => onIndexChange(back ? current - 1 : current + 1)}
            >
              <Chevron direction={direction} />
              <span className="sr-only">{back ? t('lightbox.previous') : t('lightbox.next')}</span>
            </Button>
          );
        })}
      </div>
    );

    if (fullScreen) {
      // On the page body, so the top bar and the map's own layers stay under it.
      return createPortal(
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={onPanelKey}
          className="fixed inset-0 z-[100] flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white outline-none"
        >
          <div className="flex items-center justify-between gap-3 px-3 py-2 md:px-5">
            <h2 className="text-sm font-medium text-white/80">{title}</h2>
            <div className="flex gap-1">
              {expandButton}
              {closeButton}
            </div>
          </div>
          <figure className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="relative min-h-0 flex-1">
              <FramedPhoto
                photo={photo}
                variant="large"
                fit="contain"
                sizes="100vw"
                fallbackAlt={fallbackAlt}
                className="h-full w-full !bg-transparent"
              />
              <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
            </div>
            <figcaption
              className="mx-auto flex max-h-24 w-full max-w-3xl flex-col gap-1 overflow-y-auto px-4"
              tabIndex={photo.caption ? 0 : undefined}
            >
              {caption}
            </figcaption>
          </figure>
          {thumbnailStrip(true)}
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
            {arrows('size-11 min-h-11 min-w-11', true)}
          </div>
        </section>,
        document.body,
      );
    }

    if (popover) {
      return (
        <section
          ref={panelRef}
          role="dialog"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={onPanelKey}
          style={{
            width: POPOVER_WIDTH,
            top: place?.top ?? 0,
            left: place?.left ?? 0,
            visibility: place ? 'visible' : 'hidden',
          }}
          className="fixed z-40 flex flex-col gap-2 rounded-card bg-surface p-2.5 text-text shadow-xl outline-none"
        >
          {/* The small tip that points at the pin. */}
          <span
            aria-hidden="true"
            style={{ left: (place?.tip ?? POPOVER_WIDTH / 2) - 7 }}
            className={`absolute size-3.5 rotate-45 bg-surface ${place?.below ? '-top-1.5' : '-bottom-1.5'}`}
          />
          <div className="relative flex items-center justify-between gap-2">
            <h2 className="pl-1 text-sm font-medium text-text-muted">{title}</h2>
            <div className="-my-1 flex">
              {expandButton}
              {closeButton}
            </div>
          </div>
          <figure className="relative flex flex-col gap-1.5">
            <div className="relative h-44 overflow-hidden rounded-md bg-surface-muted">
              <FramedPhoto
                photo={photo}
                variant="medium"
                fit="cover"
                sizes="288px"
                fallbackAlt={fallbackAlt}
                className="h-full w-full"
              />
              <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
            </div>
            {photo.caption || date ? (
              <figcaption className="flex flex-col gap-0.5 px-1 text-sm">
                {photo.caption ? <span className="line-clamp-2 font-medium">{photo.caption}</span> : null}
                {date ? (
                  <span className="text-xs text-text-muted">
                    <time dateTime={date}>
                      {format.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'UTC' })}
                    </time>
                  </span>
                ) : null}
              </figcaption>
            ) : null}
          </figure>
          <div className="relative flex items-center justify-between gap-2">
            {arrows('size-9 min-h-9 min-w-9', false)}
          </div>
        </section>
      );
    }

    const arrow = 'size-11 min-h-11 min-w-11 px-0';
    return (
      <section
        ref={panelRef}
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onPanelKey}
        className="fixed inset-x-2 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex max-h-[52dvh] flex-col gap-2 overflow-hidden rounded-card bg-surface p-3 text-text shadow-xl outline-none md:inset-x-auto md:top-[72px] md:right-4 md:bottom-4 md:max-h-none md:w-[24rem] md:p-4 lg:w-[28rem]"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <div className="-m-1 flex">
            {expandButton}
            {closeButton}
          </div>
        </div>
        <figure className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="relative min-h-[28dvh] flex-1 md:min-h-0">
            <FramedPhoto
              photo={photo}
              variant="large"
              fit="contain"
              sizes="(min-width: 1024px) 28rem, (min-width: 768px) 24rem, 95vw"
              fallbackAlt={fallbackAlt}
              className="h-full w-full !bg-transparent"
            />
            <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
          </div>
          <figcaption
            className="flex max-h-20 flex-col gap-1 overflow-y-auto"
            tabIndex={photo.caption ? 0 : undefined}
          >
            {caption}
          </figcaption>
        </figure>
        <div className="flex items-center justify-between gap-3">
          {arrows(arrow.replace(' px-0', ''), false)}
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
      size="xl"
    >
      <figure className="flex flex-col gap-3">
        <div className="relative">
          <FramedPhoto
            photo={photo}
            variant="large"
            fit="contain"
            sizes="(min-width: 1152px) 64rem, 95vw"
            fallbackAlt={fallbackAlt}
            className="h-[56dvh] w-full rounded-md"
          />
          <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
          {(['left', 'right'] as const).map((direction) => {
            const back = direction === 'left';
            return (
              <Button
                key={direction}
                type="button"
                variant="secondary"
                className={`absolute top-1/2 ${back ? 'left-2' : 'right-2'} size-11 min-h-11 min-w-11 -translate-y-1/2 px-0 shadow-md disabled:opacity-30`}
                disabled={back ? current === 0 : current === last}
                onClick={() => onIndexChange(back ? current - 1 : current + 1)}
              >
                <Chevron direction={direction} />
                <span className="sr-only">{back ? t('lightbox.previous') : t('lightbox.next')}</span>
              </Button>
            );
          })}
        </div>
        {/* Fixed height: a long caption scrolls here instead of pushing the photo and the buttons. */}
        <figcaption
          className="flex h-20 flex-col gap-1 overflow-y-auto"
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
      {thumbnailStrip(false)}
    </Dialog>
  );
}

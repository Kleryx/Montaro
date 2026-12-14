'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { PhotoUpload } from '@/features/photo-upload/PhotoUpload';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { fetchPhotos, type Photo, photosKey } from './api';
import { FramedPhoto, photoDescription } from './PhotoImage';
import { PhotoCredit } from './PhotoCredit';
import { PhotoLightbox } from './PhotoLightbox';
import { orderAlongTrail } from './order';

/** With a trail line, the gallery loads up to this many pages so it can be ordered start to end. */
const MAX_ORDERED_PAGES = 10;
/** Height of the one-row strip: follows the window's height, within these bounds. */
const STRIP_HEIGHT = 'clamp(140px, 24vh, 260px)';
const STRIP_GAP = 12;

function StatusBadge({ status }: { status: Photo['status'] }) {
  const t = useTranslations('photos');
  if (status === 'visible') return null;
  const label =
    status === 'pending_review'
      ? t('gallery.pendingReview')
      : status === 'rejected'
        ? t('gallery.rejected')
        : t('gallery.processing');
  return (
    <span className="absolute start-2 top-2 rounded-full border border-border-strong bg-surface px-2 py-0.5 text-xs font-semibold text-text">
      {label}
    </span>
  );
}

export interface PhotoGalleryProps {
  targetType: 'trail' | 'poi';
  targetId: string;
  /** Id of the heading, for `aria-labelledby`. */
  headingId: string;
  /** Alternative text of a photo with neither alt text nor caption. */
  fallbackAlt: string;
  /** The trail line (`MultiLineString` coordinates): photos go from its start to its end. */
  trailParts?: readonly (readonly (readonly number[])[])[];
  /** Shows "Add photos". Places have no upload yet. */
  canAdd?: boolean;
  /** Renders nothing while there is no photo (a place without photos shows no empty block). */
  hideWhenEmpty?: boolean;
}

/**
 * The photos of a trail or a place (#749): a grid, the viewer, and for trails "Add photos". Only
 * the photos the API sends are shown: visible ones, plus the author's own in any state. Author and
 * licence are behind the "i" of each photo.
 */
export function PhotoGallery({
  targetType,
  targetId,
  headingId,
  fallbackAlt,
  trailParts,
  canAdd = false,
  hideWhenEmpty = false,
}: PhotoGalleryProps) {
  const t = useTranslations('photos');
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useSession();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  // Folded, the photos fill exactly one row; "See all" opens the full grid.
  const [expanded, setExpanded] = useState(false);
  const strip = useRef<HTMLUListElement | null>(null);
  const [fits, setFits] = useState(4);
  useEffect(() => {
    const element = strip.current;
    if (!element || expanded) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      // 4:3 photos at the strip's height; the ones that fit are stretched to fill the row.
      setFits(Math.max(1, Math.floor((width + STRIP_GAP) / (height * (4 / 3) + STRIP_GAP))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });
  const opener = useRef<HTMLElement | null>(null);

  function openPhoto(index: number | null) {
    if (index === null) {
      // The viewer has no trigger of its own, so focus goes back to the thumbnail by hand.
      const element = opener.current;
      setTimeout(() => element?.focus(), 0);
    } else if (open === null && document.activeElement instanceof HTMLElement) {
      opener.current = document.activeElement;
    }
    setOpen(index);
  }

  const query = useInfiniteQuery({
    queryKey: photosKey(targetType, targetId),
    queryFn: ({ pageParam, signal }) => fetchPhotos(targetType, targetId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  const ordered = trailParts !== undefined;
  const pageCount = query.data?.pages.length ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    if (ordered && hasNextPage && !isFetchingNextPage && pageCount < MAX_ORDERED_PAGES) {
      void fetchNextPage();
    }
  }, [ordered, hasNextPage, isFetchingNextPage, pageCount, fetchNextPage]);

  const pages = query.data?.pages;
  const loaded = useMemo(() => pages?.flatMap((page) => page.items), [pages]);
  const userId = user?.id ?? null;
  const photos = useMemo(() => {
    // The API sends the author's own photos in any state; nobody else sees them.
    const shown = (loaded ?? []).filter(
      (photo) => photo.status === 'visible' || (userId !== null && photo.author.id === userId),
    );
    return orderAlongTrail(shown, trailParts);
  }, [loaded, userId, trailParts]);

  function onAdd() {
    if (status === 'anonymous') {
      const here = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    setAdding(true);
  }

  if (hideWhenEmpty && !query.isError && (query.isPending || photos.length === 0)) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="text-xl font-semibold">
          {t('gallery.title')}
        </h2>
        {canAdd && !adding ? (
          <Button type="button" variant="secondary" disabled={status === 'loading'} onClick={onAdd}>
            {status === 'anonymous' ? t('gallery.login') : t('gallery.add')}
          </Button>
        ) : null}
      </div>

      {canAdd && adding ? (
        <PhotoUpload target={{ type: 'trail', id: targetId }} onClose={() => setAdding(false)} />
      ) : null}

      {query.isPending ? <p role="status">{t('gallery.loading')}</p> : null}
      {query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p>{t('gallery.loadFailed')}</p>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {t('gallery.retry')}
          </Button>
        </div>
      ) : null}
      {query.isSuccess && photos.length === 0 ? (
        <EmptyState
          title={t('gallery.empty')}
          headingLevel={3}
          illustration="/illustrations/photos.svg"
        />
      ) : null}

      {photos.length > 0 && !expanded ? (
        <ul
          ref={strip}
          className="flex overflow-hidden"
          style={{ height: STRIP_HEIGHT, gap: STRIP_GAP }}
        >
          {photos.slice(0, fits).map((photo, index) => (
            <li key={photo.id} className="relative h-full min-w-0 flex-1">
              <button
                type="button"
                disabled={!photo.urls}
                aria-label={t('gallery.open', {
                  description: photoDescription(photo, fallbackAlt),
                })}
                onClick={() => openPhoto(index)}
                className="group block h-full w-full overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:[&_img]:transition-transform motion-safe:[&_img]:duration-200 motion-safe:[&_img]:ease-out motion-safe:hover:[&_img]:scale-105 motion-safe:focus-visible:[&_img]:scale-105"
              >
                <FramedPhoto
                  photo={photo}
                  variant="thumb"
                  sizes="(min-width: 1024px) 20rem, 50vw"
                  fallbackAlt={fallbackAlt}
                  className="h-full w-full rounded-md"
                />
              </button>
              <StatusBadge status={photo.status} />
              <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
            </li>
          ))}
        </ul>
      ) : null}

      {photos.length > 0 && expanded ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-1">
              <div className="relative">
                <button
                  type="button"
                  disabled={!photo.urls}
                  aria-label={t('gallery.open', {
                    description: photoDescription(photo, fallbackAlt),
                  })}
                  onClick={() => openPhoto(index)}
                  className="group block min-h-11 w-full overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:[&_img]:transition-transform motion-safe:[&_img]:duration-200 motion-safe:[&_img]:ease-out motion-safe:hover:[&_img]:scale-105 motion-safe:focus-visible:[&_img]:scale-105"
                >
                  <FramedPhoto
                    photo={photo}
                    variant="thumb"
                    sizes="(min-width: 1024px) 16rem, (min-width: 640px) 33vw, 50vw"
                    fallbackAlt={fallbackAlt}
                    className="aspect-[4/3] w-full rounded-md"
                  />
                </button>
                <StatusBadge status={photo.status} />
                <PhotoCredit credit={photo.credit} uploaderName={photo.author.display_name} />
              </div>
              {photo.caption ? <p className="text-sm">{photo.caption}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {photos.length > 0 && (expanded || photos.length > fits || query.hasNextPage) ? (
        <div className="flex flex-wrap gap-3">
          {expanded && query.hasNextPage ? (
            <Button
              type="button"
              variant="secondary"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t('gallery.loadMore')}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" onClick={() => setExpanded((value) => !value)}>
            {expanded
              ? t('gallery.showLess')
              : query.hasNextPage
                ? t('gallery.showAllMany')
                : t('gallery.showAll', { count: photos.length })}
          </Button>
        </div>
      ) : null}

      <PhotoLightbox
        photos={photos}
        index={open}
        onIndexChange={openPhoto}
        fallbackAlt={fallbackAlt}
      />
    </section>
  );
}

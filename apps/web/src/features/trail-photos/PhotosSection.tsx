'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import { PhotoUpload } from '@/features/photo-upload/PhotoUpload';
import type { TrailDetail } from '@/features/trail-page/api';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { fetchPhotos, type Photo, photosKey } from './api';
import { PhotoImage, photoDescription } from './PhotoImage';
import { PhotoLightbox } from './PhotoLightbox';

export { PhotoLightbox };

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

/** The trail page's photos: gallery, viewer and "Add photos". */
export function PhotosSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('photos');
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useSession();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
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
    queryKey: photosKey('trail', trail.id),
    queryFn: ({ pageParam, signal }) => fetchPhotos('trail', trail.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  // The API sends the author's own photos in any state; nobody else sees them.
  const photos = (query.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (photo) => photo.status === 'visible' || (user !== null && photo.author.id === user.id),
  );

  function onAdd() {
    if (status === 'anonymous') {
      const here = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    setAdding(true);
  }

  return (
    <section aria-labelledby="trail-photos-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="trail-photos-title" className="text-xl font-semibold">
          {t('gallery.title')}
        </h2>
        {!adding ? (
          <Button type="button" variant="secondary" disabled={status === 'loading'} onClick={onAdd}>
            {status === 'anonymous' ? t('gallery.login') : t('gallery.add')}
          </Button>
        ) : null}
      </div>

      {adding ? (
        <PhotoUpload target={{ type: 'trail', id: trail.id }} onClose={() => setAdding(false)} />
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
        <EmptyState title={t('gallery.empty')} headingLevel={3} illustration="/illustrations/photos.svg" />
      ) : null}

      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-1">
              <div className="relative overflow-hidden rounded-md bg-surface-muted">
                <button
                  type="button"
                  disabled={!photo.urls}
                  aria-label={t('gallery.open', {
                    description: photoDescription(photo, t('gallery.noDescription')),
                  })}
                  onClick={() => openPhoto(index)}
                  className="block min-h-11 w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <PhotoImage
                    photo={photo}
                    sizes="(min-width: 640px) 33vw, 50vw"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </button>
                <StatusBadge status={photo.status} />
              </div>
              {photo.caption ? <p className="text-sm">{photo.caption}</p> : null}
              {photo.status === 'visible' ? (
                <FlagButton target={{ type: 'photo', id: photo.id }} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {query.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('gallery.loadMore')}
        </Button>
      ) : null}

      <PhotoLightbox photos={photos} index={open} onIndexChange={openPhoto} />
    </section>
  );
}

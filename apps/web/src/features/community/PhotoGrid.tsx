'use client';

import { Callout, Skeleton } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { errorKey, fetchGrid, type GridFilter, gridKey } from './client';
import { PlaceLine } from './shared';
import { Button, Icon } from './ui';

/**
 * Photos of the community, as a grid like Instagram's: the public photos of one person
 * (`{ userId }`) or of one trail, peak or hut (`{ place }`). Each photo leads to its post, and the
 * place it is about is under it. Meant to be placed on a person's page and on a place's page.
 */
export function PhotoGrid({ filter, showPlace = true }: { filter: GridFilter; showPlace?: boolean }) {
  const t = useTranslations('community');
  const query = useInfiniteQuery({
    queryKey: gridKey(filter),
    queryFn: ({ pageParam, signal }) => fetchGrid(filter, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  if (query.isPending) {
    return (
      <div className="community-shimmer grid grid-cols-3 gap-1 sm:gap-2">
        <Skeleton className="aspect-square rounded-xl" label={t('grid.loading')} />
        <Skeleton className="aspect-square rounded-xl" />
        <Skeleton className="aspect-square rounded-xl" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Callout variant="critical" title={t('grid.loadFailed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
        <Button
          variant="secondary"
          icon={<Icon name="refresh" className="size-[18px]" />}
          onClick={() => void query.refetch()}
        >
          {t('feed.retry')}
        </Button>
      </div>
    );
  }
  const photos = query.data.pages.flatMap((page) => page.items);
  if (photos.length === 0) return <p className="text-sm text-text-muted">{t('grid.empty')}</p>;

  return (
    <section aria-label={t('grid.title')} className="flex flex-col gap-3">
      <ul className="grid grid-cols-3 gap-1 sm:gap-2">
        {photos.map((photo) => (
          <li key={photo.id} className="community-rise flex flex-col gap-1">
            <Link
              href={`/community/posts/${encodeURIComponent(photo.post_id)}`}
              className="group relative block aspect-square overflow-hidden rounded-xl bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
            >
              <img
                src={photo.urls.thumb_400}
                srcSet={`${photo.urls.thumb_400} 400w, ${photo.urls.medium_1024} 1024w`}
                sizes="(min-width: 768px) 12rem, 33vw"
                alt={photo.alt_text || photo.caption || t('grid.photoBy', { name: photo.author.display_name })}
                loading="lazy"
                className="size-full object-cover transition-transform duration-300 ease-out motion-safe:group-hover:scale-105"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/15 motion-reduce:transition-none"
              />
            </Link>
            {showPlace && photo.place ? <PlaceLine place={photo.place} /> : null}
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          icon={<Icon name="down" className="size-[18px]" />}
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('feed.loadingMore') : t('feed.more')}
        </Button>
      ) : null}
    </section>
  );
}

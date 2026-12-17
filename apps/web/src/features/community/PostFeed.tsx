'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type CSSProperties, useEffect, useRef, useSyncExternalStore } from 'react';

import { errorKey, fetchFeed, feedKey } from './client';
import { PostCard } from './PostCard';
import { PostCardSkeleton } from './PostCardSkeleton';
import type { FeedScope } from './schemas';
import { Button, Detail, EmptyState, Icon, LoadError, Tile } from './ui';

const WIDE = '(min-width: 80rem)';
function onWide(changed: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
}

/** Two columns of posts on a wide screen. Each post keeps its column when the next page comes. */
function useColumns(): number {
  return useSyncExternalStore(
    onWide,
    () => (window.matchMedia(WIDE).matches ? 2 : 1),
    () => 1,
  );
}

/** One tab of the feed: posts one page at a time, the next page loads as the end comes into view. */
export function PostFeed({
  scope,
  countyId,
  empty,
}: {
  scope: FeedScope;
  countyId: string | null;
  /** What to show when this tab has no posts. */
  empty: { title: string; description: string };
}) {
  const t = useTranslations('community');
  const columns = useColumns();
  const query = useInfiniteQuery({
    queryKey: feedKey(scope, countyId),
    queryFn: ({ pageParam, signal }) => fetchFeed(scope, countyId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, error } = query;

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    // After a failed page only the person asks again; asking by itself would never stop.
    if (!node || !hasNextPage || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (query.isPending) {
    return (
      <div className="grid gap-5 xl:grid-cols-2" role="status">
        <span className="sr-only">{t('feed.loading')}</span>
        <PostCardSkeleton />
        <PostCardSkeleton />
      </div>
    );
  }
  if (query.isError) {
    return (
      <LoadError
        title={t('feed.loadFailed')}
        text={t(`errors.${errorKey(query.error)}`)}
        retry={t('feed.retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const pages = query.data.pages;
  const posts = pages.flatMap((page) => page.items);
  // `for_you` with nothing to match on is the newest public posts: say so, do not pretend.
  const generic = scope === 'for_you' && pages[0]?.personalized === false;

  if (posts.length === 0) {
    // A new person gets next steps; the "near me" tab already says what to do (pick a county).
    const welcome =
      scope === 'nearby' ? undefined : (
        <ul className="mt-2 flex w-full max-w-md flex-col gap-2 text-left text-sm">
          <li className="community-inset flex items-center gap-3 px-3 py-3">
            <Tile icon="pin" tone="trail" size="sm" />
            <span>{t('empty.suggestions.regions')}</span>
          </li>
          <li className="community-inset flex items-center gap-3 px-3 py-3">
            <Tile icon="camera" tone="people" size="sm" />
            <span>{t('empty.suggestions.post')}</span>
          </li>
        </ul>
      );
    return (
      <EmptyState
        icon={
          <Tile icon="mountain" tone="trail" size="lg" />
        }
        title={empty.title}
        description={empty.description}
        action={welcome}
        headingLevel={2}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {generic ? (
        <p className="px-1 text-sm text-text-muted">
          <Detail icon="info">{t('feed.notPersonalized')}</Detail>
        </p>
      ) : null}
      <div className="flex items-start gap-5">
        {Array.from({ length: columns }, (_, column) => (
          <ul key={column} className="flex min-w-0 flex-1 flex-col gap-5">
            {posts.map((post, index) =>
              index % columns === column ? (
                // The first cards come in one after the other; later pages appear at once.
                <li
                  key={post.id}
                  className="community-rise"
                  style={{ '--community-delay': `${Math.min(index, 4) * 60}ms` } as CSSProperties}
                >
                  <PostCard post={post} />
                </li>
              ) : null,
            )}
          </ul>
        ))}
      </div>
      <div ref={end} />
      {isFetchNextPageError ? (
        <LoadError title={t('feed.moreFailed')} text={t(`errors.${errorKey(error)}`)} />
      ) : null}
      {hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          icon={<Icon name="down" className="size-[18px]" />}
          loading={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? t('feed.loadingMore') : t('feed.more')}
        </Button>
      ) : (
        <p className="flex items-center justify-center gap-2 py-2 text-sm text-text-muted">
          <Icon name="mountain" className="size-[18px]" />
          {t('feed.end')}
        </p>
      )}
    </div>
  );
}

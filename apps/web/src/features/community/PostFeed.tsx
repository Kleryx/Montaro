'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { Link } from '@/i18n/navigation';

import { errorKey, fetchFeed, feedKey } from './client';
import { PostCard } from './PostCard';
import type { FeedScope } from './schemas';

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
  const query = useInfiniteQuery({
    queryKey: feedKey(scope, countyId),
    queryFn: ({ pageParam, signal }) => fetchFeed(scope, countyId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage, error } = query;

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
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
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <span className="sr-only">{t('feed.loading')}</span>
        <Skeleton className="h-80" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Callout variant="critical" title={t('feed.loadFailed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('feed.retry')}
        </Button>
      </div>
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
        <ul className="flex flex-col gap-2 text-left text-sm">
          <li>{t('empty.suggestions.regions')}</li>
          <li>
            <Link href="/community/clubs" className="font-semibold underline">
              {t('empty.suggestions.clubs')}
            </Link>
          </li>
          <li>{t('empty.suggestions.post')}</li>
        </ul>
      );
    return (
      <EmptyState
        title={empty.title}
        description={empty.description}
        action={welcome}
        headingLevel={2}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {generic ? <p className="px-4 text-sm text-text-muted sm:px-0">{t('feed.notPersonalized')}</p> : null}
      <ul className="flex flex-col gap-4">
        {posts.map((post) => (
          <li key={post.id}>
            <PostCard post={post} />
          </li>
        ))}
      </ul>
      <div ref={end} />
      {query.isFetchNextPageError ? (
        <Callout variant="critical" title={t('feed.moreFailed')}>
          {t(`errors.${errorKey(error)}`)}
        </Callout>
      ) : null}
      {hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? t('feed.loadingMore') : t('feed.more')}
        </Button>
      ) : (
        <p className="text-center text-sm text-text-muted">{t('feed.end')}</p>
      )}
    </div>
  );
}

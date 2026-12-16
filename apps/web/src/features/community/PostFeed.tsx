'use client';

import { Button, Callout, EmptyState } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type CSSProperties, useEffect, useRef } from 'react';

import { errorKey, fetchFeed, feedKey } from './client';
import { PostCard } from './PostCard';
import { PostCardSkeleton } from './PostCardSkeleton';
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
        <PostCardSkeleton />
        <PostCardSkeleton />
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
          <li>{t('empty.suggestions.post')}</li>
        </ul>
      );
    return (
      <EmptyState
        className="community-rise items-center rounded-card border border-dashed border-border-strong bg-surface px-4 text-center"
        icon={
          <svg
            viewBox="0 0 64 64"
            className="size-16 text-brand"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="8" y="14" width="48" height="36" rx="6" />
            <path d="M8 42l13-13 10 10 8-8 17 17" />
            <circle cx="43" cy="26" r="4" />
          </svg>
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
      {generic ? <p className="px-4 text-sm text-text-muted sm:px-0">{t('feed.notPersonalized')}</p> : null}
      <ul className="flex flex-col gap-4">
        {posts.map((post, index) => (
          // The first cards come in one after the other; later pages appear at once.
          <li
            key={post.id}
            className="community-rise"
            style={{ '--community-delay': `${Math.min(index, 4) * 60}ms` } as CSSProperties}
          >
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

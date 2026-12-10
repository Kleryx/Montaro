'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import './ai-search.css';

import { fetchTrailPage, type TrailSummary } from '../explore/api';
import { TrailCard } from '../explore/TrailCard';

export interface AiResultsProps {
  /** Query string of `GET /api/v1/trails` for the current filters. */
  query: string;
  /** The first page of the AI answer; it is used as is while the filters are not changed. */
  initial: { query: string; items: TrailSummary[]; nextCursor: string | null; searchId: number };
}

const GAP = 8;
const STAGGER_MS = 90;
const MAX_STAGGER = 8;

/** The trails of the AI answer; after a filter is edited, the regular trail list API is used. */
export function AiResults({ query, initial }: AiResultsProps) {
  const t = useTranslations('ai-search');
  const pristine = query === initial.query;
  const trails = useInfiniteQuery({
    queryKey: ['ai-search-trails', initial.searchId, query],
    queryFn: ({ pageParam, signal }) => fetchTrailPage(query, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    initialData: pristine
      ? {
          pages: [
            {
              items: initial.items,
              next_cursor: initial.nextCursor,
              total_estimate: initial.items.length,
            },
          ],
          pageParams: [null],
        }
      : undefined,
    staleTime: pristine ? Infinity : undefined,
  });
  const items = trails.data?.pages.flatMap((page) => page.items) ?? [];

  if (trails.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton label={t('results.loading')} className="h-6 w-40" />
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="w-full" />
        ))}
      </div>
    );
  }

  if (trails.isError && items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <Callout variant="critical" title={t('results.error')} />
        <Button onClick={() => void trails.refetch()}>{t('errors.retry')}</Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title={t('results.title')}
        description={t('results.empty')}
        illustration="/illustrations/search.svg"
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('results.title')}</h2>
      <p role="status" className="text-sm text-text-muted">
        {t('results.count', { count: items.length })}
      </p>
      <ul aria-label={t('results.list')} className="mt-ai-results m-0 p-0">
        {items.map((trail, index) => (
          <TrailCard
            key={trail.id}
            trail={trail}
            style={
              {
                marginBottom: GAP,
                '--mt-ai-delay': `${Math.min(index, MAX_STAGGER) * STAGGER_MS}ms`,
              } as CSSProperties
            }
          />
        ))}
      </ul>
      {trails.isError ? <Callout variant="critical" title={t('results.moreError')} /> : null}
      {trails.hasNextPage ? (
        <Button
          variant="secondary"
          disabled={trails.isFetchingNextPage}
          onClick={() => void trails.fetchNextPage()}
        >
          {trails.isFetchingNextPage ? t('results.loadingMore') : t('results.more')}
        </Button>
      ) : null}
    </div>
  );
}

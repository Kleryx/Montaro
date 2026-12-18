'use client';

import { Button, EmptyState, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { ErrorState } from '@/components/ErrorState';
import { ApiError } from '@/lib/api';
import { useOnlineStatus } from '@/lib/online';

import { CARD_HEIGHT, TrailCard } from './TrailCard';
import { useTrails } from './useTrails';
import { useWindow, VIRTUALIZE_OVER } from './useWindow';

const GAP = 8;
const ROW = CARD_HEIGHT + GAP;
const TOTAL_CAP = 10_000;

export interface TrailListProps {
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
  onReset: () => void;
  trails: ReturnType<typeof useTrails>;
  /** The list sits on a clear-glass sheet: the cards are glass tiles. */
  glass?: boolean;
  /** Shows the details popover when the pointer rests on a card (Explore); off on /trails (#1318). */
  popover?: boolean;
  /** `list` (one column, windowed) or `grid` (several columns, all cards rendered); #1462. */
  layout?: 'list' | 'grid';
}

/** The list: loading, empty, error and offline states; infinite scroll; windowing over 50 cards. */
export function TrailList({
  highlightedId,
  onHighlight,
  onReset,
  trails,
  glass = false,
  popover = true,
  layout = 'list',
}: TrailListProps) {
  const t = useTranslations('explore');
  const online = useOnlineStatus();
  const listRef = useRef<HTMLUListElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { items, total, hasNextPage, isFetchingNextPage, fetchNextPage } = trails;
  const grid = layout === 'grid';
  const virtual = !grid && items.length > VIRTUALIZE_OVER;
  const { start, end } = useWindow(listRef, items.length, ROW, virtual);

  // Infinite scroll: the next page loads when the end of the list comes near the viewport.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  if (trails.isPending) {
    if (!online || trails.fetchStatus === 'paused') {
      return (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-text-muted">
            {t('errors.offline')}
          </p>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton label={t('list.loading')} className="h-6 w-40" />
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="w-full" />
        ))}
      </div>
    );
  }

  if (trails.isError && items.length === 0) {
    const tooLarge = trails.error instanceof ApiError && trails.error.code === 'bbox_too_large';
    return (
      <div className="flex flex-col gap-3">
        <ErrorState
          message={tooLarge ? t('errors.bboxTooLarge') : t('errors.load')}
          onRetry={() => void trails.refetch()}
        />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <EmptyState
          title={t('empty.title')}
          illustration="/illustrations/search.svg"
          description={t('empty.description')}
          action={<Button onClick={onReset}>{t('empty.reset')}</Button>}
        />
      </div>
    );
  }

  const visible = items.slice(start, end);
  const count =
    total !== null && total >= TOTAL_CAP
      ? t('list.countAtLeast', { count: TOTAL_CAP })
      : t('list.count', { count: total ?? items.length });

  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-sm text-text-muted">
        {count}
      </p>
      <ul
        ref={listRef}
        aria-label={t('list.label')}
        className={
          grid
            ? 'm-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 xl:grid-cols-3'
            : 'relative m-0 p-0'
        }
        style={virtual ? { height: items.length * ROW } : undefined}
      >
        {visible.map((trail, offset) => {
          const index = start + offset;
          return (
            <TrailCard
              key={trail.id}
              trail={trail}
              highlighted={trail.id === highlightedId}
              onHighlight={onHighlight}
              glass={glass}
              popover={popover}
              compare
              position={{ index, size: items.length }}
              style={
                virtual
                  ? { position: 'absolute', insetInline: 0, top: index * ROW }
                  : grid
                    ? undefined
                    : { marginBottom: GAP }
              }
            />
          );
        })}
      </ul>
      <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      {trails.isError ? (
        <div className="flex flex-col gap-2">
          <ErrorState message={t('errors.more')} onRetry={() => void fetchNextPage()} />
        </div>
      ) : null}
      {isFetchingNextPage ? (
        <Skeleton label={t('list.loadingMore')} className="h-12 w-full" />
      ) : hasNextPage && !trails.isError ? (
        <Button variant={glass ? 'glass' : 'secondary'} onClick={() => void fetchNextPage()}>
          {t('list.more')}
        </Button>
      ) : null}
      <p className="text-sm text-text-muted">{t('list.attribution')}</p>
    </div>
  );
}

'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';

import { decide, listQueue, queueKey } from './client';
import { QueueItemCard } from './QueueItemCard';
import {
  DEFAULT_FILTERS,
  QUEUE_STATUSES,
  QUEUE_TYPES,
  type QueueFilters,
  type QueueStatus,
} from './schemas';

const selectClass =
  'h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

export function Queue() {
  const t = useTranslations('admin-moderation');
  const client = useQueryClient();
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_FILTERS);
  const [saved, setSaved] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: Error } | null>(null);
  const statusId = useId();
  const typeId = useId();

  const queue = useInfiniteQuery({
    queryKey: queueKey(filters),
    queryFn: ({ pageParam, signal }) => listQueue(filters, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = queue.data?.pages.flatMap((page) => page.items) ?? [];

  const mutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: Parameters<typeof decide>[1] }) =>
      decide(id, decision),
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <form className="mt-4 flex flex-wrap items-end gap-4" aria-label={t('filters.title')}>
        <div className="flex flex-col gap-1">
          <label htmlFor={statusId} className="text-sm font-medium">
            {t('filters.status')}
          </label>
          <select
            id={statusId}
            value={filters.status}
            className={selectClass}
            onChange={(event) => {
              setSaved(false);
              setFilters((current) => ({ ...current, status: event.target.value as QueueStatus }));
            }}
          >
            {QUEUE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`filters.statuses.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={typeId} className="text-sm font-medium">
            {t('filters.type')}
          </label>
          <select
            id={typeId}
            value={filters.type}
            className={selectClass}
            onChange={(event) => {
              setSaved(false);
              setFilters((current) => ({ ...current, type: event.target.value }));
            }}
          >
            <option value="">{t('filters.allTypes')}</option>
            {QUEUE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </select>
        </div>
      </form>

      <div className="mt-2" role="status">
        {saved ? <p className="font-medium">{t('decision.saved')}</p> : null}
      </div>

      <div className="mt-4" aria-live="polite">
        {queue.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
        {queue.isError ? (
          <Callout variant="critical" title={t('loadFailed')}>
            <Button variant="secondary" onClick={() => void queue.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : null}
        {queue.isSuccess && items.length === 0 ? (
          <EmptyState title={t('empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-3">
            {items.map((item) => (
              <QueueItemCard
                key={item.id}
                item={item}
                pending={pendingId === item.id}
                error={failed?.id === item.id ? failed.error : null}
                onDecide={(decision) => {
                  setSaved(false);
                  setFailed(null);
                  setPendingId(item.id);
                  mutation.mutate(
                    { id: item.id, decision },
                    {
                      onSuccess: () => {
                        setSaved(true);
                        void client.invalidateQueries({
                          queryKey: ['admin', 'moderation', 'queue'],
                        });
                      },
                      onError: (error) => setFailed({ id: item.id, error }),
                      onSettled: () => setPendingId(null),
                    },
                  );
                }}
              />
            ))}
          </ul>
        ) : null}
        {queue.hasNextPage ? (
          <div className="mt-4">
            <Button
              variant="secondary"
              onClick={() => void queue.fetchNextPage()}
              disabled={queue.isFetchingNextPage}
            >
              {t('loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** `/admin/moderation`: the moderation queue, for `moderator` and `admin` only. */
export function ModerationPage() {
  return (
    <AdminSection path="moderation">
      <Queue />
    </AdminSection>
  );
}

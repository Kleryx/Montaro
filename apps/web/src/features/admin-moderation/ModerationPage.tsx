'use client';

import { Button, Callout, EmptyState, Select, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { decide, listQueue, queueKey } from './client';
import { QueueItemCard } from './QueueItemCard';
import {
  DEFAULT_FILTERS,
  QUEUE_STATUSES,
  QUEUE_TYPES,
  type QueueFilters,
  type QueueStatus,
} from './schemas';

export function Queue() {
  const t = useTranslations('admin-moderation');
  const client = useQueryClient();
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_FILTERS);
  const [saved, setSaved] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: Error } | null>(null);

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
      <AdminPageHeader title={t('title')} description={t('intro')} />
      <form className="mt-4 flex flex-wrap items-end gap-4" aria-label={t('filters.title')}>
        <Select
          label={t('filters.status')}
          value={filters.status}
          onValueChange={(value) => {
            setSaved(false);
            setFilters((current) => ({ ...current, status: value as QueueStatus }));
          }}
          options={QUEUE_STATUSES.map((value) => ({
            value,
            label: t(`filters.statuses.${value}`),
          }))}
        />
        <Select
          label={t('filters.type')}
          value={filters.type}
          onValueChange={(value) => {
            setSaved(false);
            setFilters((current) => ({ ...current, type: value }));
          }}
          options={[
            { value: '', label: t('filters.allTypes') },
            ...QUEUE_TYPES.map((value) => ({ value, label: t(`types.${value}`) })),
          ]}
        />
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
          <EmptyState illustration="/illustrations/admin.svg" title={t('empty')} headingLevel={2} />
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

'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { BULLETINS_KEY, listBulletins } from './client';
import { type BulletinStatus, errorKey, statusOf } from './display';
import type { Bulletin } from './schemas';

const STATUS_TONE: Record<BulletinStatus, 'brand' | 'neutral' | 'warning'> = {
  active: 'brand',
  scheduled: 'warning',
  expired: 'neutral',
};

interface Props {
  onNew: () => void;
  onEdit: (bulletin: Bulletin) => void;
}

/** All bulletins, newest period first; the status is written out, not only shown by colour. */
export function BulletinList({ onNew, onEdit }: Props) {
  const t = useTranslations('avalanche');
  const format = useFormatter();
  const query = useInfiniteQuery({
    queryKey: BULLETINS_KEY,
    queryFn: ({ pageParam, signal }) => listBulletins(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const now = new Date();

  return (
    <div className="space-y-4">
      <div>
        <Button type="button" onClick={onNew}>
          {t('admin.new')}
        </Button>
      </div>

      {query.isPending ? <Skeleton className="h-32" label={t('admin.loading')} /> : null}
      {query.isError ? (
        <Callout variant="critical" title={t('admin.list.loadFailed')}>
          <p>{t(`admin.errors.${errorKey(query.error)}`)}</p>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {t('admin.retry')}
          </Button>
        </Callout>
      ) : null}
      {query.isSuccess && items.length === 0 ? (
        <EmptyState illustration="/illustrations/admin.svg" title={t('admin.list.empty')} headingLevel={2} />
      ) : null}
      {items.length > 0 ? (
        <ul className="space-y-3">
          {items.map((bulletin) => {
            const status = statusOf(bulletin, now);
            const names = bulletin.areas.map((area) => area.name ?? t('admin.list.unnamedArea'));
            return (
              <li key={bulletin.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
                <Badge tone={STATUS_TONE[status]}>{t(`admin.list.status.${status}`)}</Badge>
                <h2 className="mt-1 text-lg font-semibold">
                  {t('admin.list.levels', {
                    below: bulletin.level_below,
                    above: bulletin.level_above,
                    threshold: bulletin.elevation_threshold_m,
                  })}
                </h2>
                <p className="text-sm text-text-muted">
                  {t('admin.list.period', {
                    from: date(bulletin.valid_from),
                    until: date(bulletin.valid_until),
                  })}
                </p>
                <p className="text-sm text-text-muted">
                  {t('admin.list.source', { name: bulletin.source_name })}
                </p>
                {names.length > 0 ? (
                  <p className="text-sm text-text-muted">
                    {t('admin.list.areas', { names: names.join(', ') })}
                  </p>
                ) : null}
                <div className="mt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t('admin.list.editFor', { from: date(bulletin.valid_from) })}
                    onClick={() => onEdit(bulletin)}
                  >
                    {t('admin.list.edit')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('admin.list.loadingMore') : t('admin.list.loadMore')}
        </Button>
      ) : null}
    </div>
  );
}

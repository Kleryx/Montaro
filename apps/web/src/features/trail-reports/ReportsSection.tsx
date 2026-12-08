'use client';

import { Button } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';

import { fetchReports, reportsKey } from './api';
import { ReportItem } from './ReportItem';

/** Slot of the trail page: condition reports with a freshness badge; reports over 30 days old are folded. */
export function ReportsSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-reports');
  const query = useInfiniteQuery({
    queryKey: reportsKey(trail.slug),
    queryFn: ({ pageParam, signal }) => fetchReports(trail.slug, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const current = items.filter((report) => report.freshness !== 'old');
  const old = items.filter((report) => report.freshness === 'old');

  return (
    <section
      id="trail-reports"
      aria-labelledby="trail-reports-title"
      className="flex flex-col gap-4"
    >
      <h2 id="trail-reports-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('notice')}</p>

      {query.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : query.isError ? (
        <div className="flex flex-col gap-2">
          <p role="alert">{t('loadFailed')}</p>
          <Button variant="secondary" className="self-start" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <>
          {current.length > 0 ? (
            <ul aria-label={t('listLabel')} className="flex flex-col gap-3">
              {current.map((report) => (
                <ReportItem key={report.id} report={report} />
              ))}
            </ul>
          ) : (
            <p>{t('noRecent')}</p>
          )}
          {old.length > 0 ? (
            <details className="rounded-lg border border-border p-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                {t('oldTitle', { count: old.length })}
              </summary>
              <ul aria-label={t('oldListLabel')} className="mt-2 flex flex-col gap-3">
                {old.map((report) => (
                  <ReportItem key={report.id} report={report} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}

      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
        </Button>
      ) : null}
    </section>
  );
}

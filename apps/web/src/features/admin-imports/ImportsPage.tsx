'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { AdminSection } from '../admin-shell/AdminSection';

import { listRuns, runsKey } from './client';
import { RunStatus } from './RunStatus';
import { KINDS, type Kind, type Run } from './schemas';
import { StatsList } from './StatsList';

export const SELECT_CLASS =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2';

export function ScheduleNote() {
  const t = useTranslations('admin-imports');
  return (
    <p className="mt-2 text-text-muted">
      {t.rich('schedule', { code: (chunks) => <code>{chunks}</code> })}
    </p>
  );
}

function RunRow({ run }: { run: Run }) {
  const t = useTranslations('admin-imports');
  const format = useFormatter();
  const started = format.dateTime(new Date(run.started_at), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <li className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{t(`kinds.${run.kind}`)}</span>
          <RunStatus status={run.status} />
        </p>
        <p className="text-sm text-text-muted">{t('list.started', { date: started })}</p>
        <p className="text-sm text-text-muted">
          {run.finished_at
            ? t('list.finished', {
                date: format.dateTime(new Date(run.finished_at), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })
            : t('list.notFinished')}
        </p>
        {run.error ? <p className="text-sm">{run.error}</p> : null}
        <p className="text-sm">{t('list.issueCounts', run.issue_counts)}</p>
        <StatsList stats={run.main_stats} compact />
      </div>
      <Link
        href={`/admin/imports/${run.id}`}
        aria-label={t('list.openFor', { kind: t(`kinds.${run.kind}`), date: started })}
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border-strong px-3 hover:bg-surface-muted"
      >
        {t('list.open')}
      </Link>
    </li>
  );
}

/** `/admin/imports`: the import runs, newest first (admin only; imports are not started here). */
export function ImportsPage() {
  const t = useTranslations('admin-imports');
  const kindId = useId();
  const [kind, setKind] = useState<Kind | null>(null);
  const runs = useInfiniteQuery({
    queryKey: runsKey(kind),
    queryFn: ({ pageParam, signal }) => listRuns(kind, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = runs.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <AdminSection path="imports">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <ScheduleNote />
      <div className="mt-4 flex flex-col gap-1">
        <label htmlFor={kindId} className="text-sm font-medium">
          {t('filters.kind')}
        </label>
        <select
          id={kindId}
          className={SELECT_CLASS}
          value={kind ?? ''}
          onChange={(event) => setKind((event.target.value || null) as Kind | null)}
        >
          <option value="">{t('filters.allKinds')}</option>
          {KINDS.map((value) => (
            <option key={value} value={value}>
              {t(`kinds.${value}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-4" aria-live="polite">
        {runs.isPending ? <Skeleton className="h-32" label={t('title')} /> : null}
        {runs.isError ? (
          <Callout variant="critical" title={t('list.loadFailed')}>
            <Button variant="secondary" onClick={() => void runs.refetch()}>
              {t('list.retry')}
            </Button>
          </Callout>
        ) : null}
        {runs.isSuccess && items.length === 0 ? (
          <EmptyState title={t('list.empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-2">
            {items.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </ul>
        ) : null}
        {runs.hasNextPage ? (
          <div className="mt-4">
            <Button
              variant="secondary"
              onClick={() => void runs.fetchNextPage()}
              disabled={runs.isFetchingNextPage}
            >
              {t('list.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}

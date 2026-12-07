'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { AdminSection } from '../admin-shell/AdminSection';

import {
  getReport,
  getRun,
  type IssueFilters,
  issuesKey,
  listIssues,
  osmLink,
  reportKey,
  runKey,
} from './client';
import { ScheduleNote, SELECT_CLASS } from './ImportsPage';
import { Markdown } from './Markdown';
import { RunStatus } from './RunStatus';
import { type Issue, type RunDetail, SEVERITIES, type Severity } from './schemas';
import { StatsList } from './StatsList';

const CELL = 'border-b border-border px-2 py-2 align-top text-left';

function IssueRow({ issue }: { issue: Issue }) {
  const t = useTranslations('admin-imports');
  const osm = osmLink(issue.osm_type, issue.osm_id);
  return (
    <tr>
      <td className={CELL}>{t(`severity.${issue.severity}`)}</td>
      <td className={CELL}>
        <code>{issue.code}</code>
      </td>
      <td className={CELL}>
        {osm ? (
          <a
            href={osm.url}
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {t('issues.osmLink', { type: osm.type, id: String(issue.osm_id) })}
          </a>
        ) : (
          t('issues.noOsm')
        )}
      </td>
      <td className={CELL}>
        {issue.trail ? (
          <Link
            href={`/trails/${issue.trail.slug}`}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {issue.trail.name ?? t('issues.unnamedTrail')}
          </Link>
        ) : (
          t('issues.noTrail')
        )}
      </td>
      <td className={CELL}>
        {issue.details ? (
          <code className="text-xs break-all">{JSON.stringify(issue.details)}</code>
        ) : (
          t('issues.noOsm')
        )}
      </td>
    </tr>
  );
}

function Issues({ run }: { run: RunDetail }) {
  const t = useTranslations('admin-imports');
  const severityId = useId();
  const codeId = useId();
  const [filters, setFilters] = useState<IssueFilters>({ severity: null, code: null });
  const issues = useInfiniteQuery({
    queryKey: issuesKey(run.id, filters),
    queryFn: ({ pageParam, signal }) => listIssues(run.id, filters, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = issues.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="mt-8" aria-labelledby={`${severityId}-title`}>
      <h2 id={`${severityId}-title`} className="text-xl font-semibold">
        {t('issues.title')}
      </h2>
      <p className="mt-1 text-sm">{t('list.issueCounts', run.issue_counts)}</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-col gap-1">
          <label htmlFor={severityId} className="text-sm font-medium">
            {t('filters.severity')}
          </label>
          <select
            id={severityId}
            className={SELECT_CLASS}
            value={filters.severity ?? ''}
            onChange={(event) =>
              setFilters((f) => ({
                ...f,
                severity: (event.target.value || null) as Severity | null,
              }))
            }
          >
            <option value="">{t('filters.allSeverities')}</option>
            {SEVERITIES.map((value) => (
              <option key={value} value={value}>
                {t(`severity.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={codeId} className="text-sm font-medium">
            {t('filters.code')}
          </label>
          <select
            id={codeId}
            className={SELECT_CLASS}
            value={filters.code ?? ''}
            onChange={(event) => setFilters((f) => ({ ...f, code: event.target.value || null }))}
          >
            <option value="">{t('filters.allCodes')}</option>
            {run.issue_codes.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-3" aria-live="polite">
        {issues.isPending ? <Skeleton className="h-24" label={t('issues.title')} /> : null}
        {issues.isError ? (
          <Callout variant="critical" title={t('issues.loadFailed')}>
            <Button variant="secondary" onClick={() => void issues.refetch()}>
              {t('list.retry')}
            </Button>
          </Callout>
        ) : null}
        {issues.isSuccess && items.length === 0 ? <p>{t('issues.empty')}</p> : null}
        {items.length > 0 ? (
          <div className="overflow-x-auto">
            <table
              className="w-full border-collapse text-sm"
              aria-labelledby={`${severityId}-title`}
            >
              <thead>
                <tr>
                  <th scope="col" className={CELL}>
                    {t('issues.severity')}
                  </th>
                  <th scope="col" className={CELL}>
                    {t('issues.code')}
                  </th>
                  <th scope="col" className={CELL}>
                    {t('issues.osm')}
                  </th>
                  <th scope="col" className={CELL}>
                    {t('issues.trail')}
                  </th>
                  <th scope="col" className={CELL}>
                    {t('issues.details')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((issue) => (
                  <IssueRow key={issue.id} issue={issue} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {issues.hasNextPage ? (
          <div className="mt-3">
            <Button
              variant="secondary"
              onClick={() => void issues.fetchNextPage()}
              disabled={issues.isFetchingNextPage}
            >
              {t('issues.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Report({ runId }: { runId: string }) {
  const t = useTranslations('admin-imports');
  const report = useQuery({
    queryKey: reportKey(runId),
    queryFn: ({ signal }) => getReport(runId, signal),
  });
  const missing = report.error instanceof ApiError && report.error.code === 'report_not_found';
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{t('report.title')}</h2>
      <div className="mt-2" aria-live="polite">
        {report.isPending ? <Skeleton className="h-24" label={t('report.title')} /> : null}
        {missing ? <p>{t('report.missing')}</p> : null}
        {report.isError && !missing ? (
          <Callout variant="critical" title={t('report.loadFailed')}>
            <Button variant="secondary" onClick={() => void report.refetch()}>
              {t('report.retry')}
            </Button>
          </Callout>
        ) : null}
        {report.isSuccess ? (
          <article className="rounded-md border border-border p-4">
            <Markdown source={report.data.markdown} />
          </article>
        ) : null}
      </div>
    </section>
  );
}

function Overview({ run }: { run: RunDetail }) {
  const t = useTranslations('admin-imports');
  const format = useFormatter();
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <h1 className="text-2xl font-semibold">
        {t('detail.title', { kind: t(`kinds.${run.kind}`), date: when(run.started_at) })}
      </h1>
      <ScheduleNote />
      <div className="mt-4 space-y-1">
        <RunStatus status={run.status} />
        <p className="text-sm text-text-muted">
          {t('list.started', { date: when(run.started_at) })}
        </p>
        <p className="text-sm text-text-muted">
          {run.finished_at
            ? t('list.finished', { date: when(run.finished_at) })
            : t('list.notFinished')}
        </p>
      </div>
      {run.error ? (
        <Callout variant="critical" title={t('detail.error')}>
          {run.error}
        </Callout>
      ) : null}
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-text-muted">{t('detail.source')}</dt>
          <dd className="break-all">{run.source_url ?? t('detail.unknown')}</dd>
        </div>
        <div>
          <dt className="text-text-muted">{t('detail.sourceDate')}</dt>
          <dd>
            {run.source_date
              ? format.dateTime(new Date(run.source_date), { dateStyle: 'medium', timeZone: 'UTC' })
              : t('detail.unknown')}
          </dd>
        </div>
        <div>
          <dt className="text-text-muted">{t('detail.checksum')}</dt>
          <dd className="break-all">{run.source_checksum ?? t('detail.unknown')}</dd>
        </div>
      </dl>
      <section className="mt-8">
        <h2 className="text-xl font-semibold">{t('detail.stats')}</h2>
        <div className="mt-2">
          {Object.keys(run.stats).length === 0 ? (
            <p>{t('detail.noStats')}</p>
          ) : (
            <StatsList stats={run.stats} />
          )}
        </div>
      </section>
    </>
  );
}

/** `/admin/imports/[id]`: a run with its statistics, filterable issues and Markdown report. */
export function ImportDetail({ id }: { id: string }) {
  const t = useTranslations('admin-imports');
  const run = useQuery({ queryKey: runKey(id), queryFn: ({ signal }) => getRun(id, signal) });
  const notFound = run.error instanceof ApiError && run.error.status === 404;
  return (
    <AdminSection path="imports">
      <Link
        href="/admin/imports"
        className="inline-flex min-h-11 items-center underline underline-offset-4"
      >
        {t('detail.back')}
      </Link>
      <div aria-live="polite">
        {run.isPending ? <Skeleton className="h-32" label={t('title')} /> : null}
        {notFound ? <EmptyState title={t('detail.notFound')} headingLevel={1} /> : null}
        {run.isError && !notFound ? (
          <Callout variant="critical" title={t('detail.loadFailed')}>
            <Button variant="secondary" onClick={() => void run.refetch()}>
              {t('list.retry')}
            </Button>
          </Callout>
        ) : null}
      </div>
      {run.isSuccess ? (
        <>
          <Overview run={run.data} />
          <Issues run={run.data} />
          <Report runId={run.data.id} />
        </>
      ) : null}
    </AdminSection>
  );
}

'use client';

import { Badge, Button, Callout, EmptyState, Input, Skeleton } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { auditKey, exportAudit, listAudit } from './client';
import { diffSnapshots, show } from './diff';
import { type AuditEntry, type AuditFilters, EMPTY_FILTERS } from './schemas';
import { ApiError } from '@/lib/api';

const SYMBOL = { added: '+', removed: '−', changed: '~', same: '' } as const;

export function SnapshotDiff({ entry }: { entry: AuditEntry }) {
  const t = useTranslations('admin-audit');
  const rows = diffSnapshots(entry.before, entry.after);
  if (rows.length === 0) return <p className="text-sm text-text-muted">{t('diff.none')}</p>;
  return (
    <div className="overflow-x-auto rounded-control border border-border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t('diff.caption')}</caption>
        <thead>
          <tr>
            <th scope="col" className="bg-surface-muted px-3 py-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
              {t('diff.field')}
            </th>
            <th scope="col" className="bg-surface-muted px-3 py-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
              {t('diff.change')}
            </th>
            <th scope="col" className="bg-surface-muted px-3 py-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
              {t('diff.before')}
            </th>
            <th scope="col" className="bg-surface-muted px-3 py-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
              {t('diff.after')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              data-diff={row.kind}
              className={row.kind === 'same' ? '' : 'bg-surface-muted font-semibold'}
            >
              <th scope="row" className="px-3 py-2 font-mono font-medium">
                {row.key}
              </th>
              <td className="px-3 py-2">
                {row.kind === 'same' ? (
                  <span className="text-text-muted">{t('diff.kind.same')}</span>
                ) : (
                  <span>
                    <span aria-hidden="true">{SYMBOL[row.kind]} </span>
                    {t(`diff.kind.${row.kind}`)}
                  </span>
                )}
              </td>
              <td className="px-3 py-2 font-mono">{row.kind === 'added' ? '' : show(row.before)}</td>
              <td className="px-3 py-2 font-mono">{row.kind === 'removed' ? '' : show(row.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EntryRow({ entry }: { entry: AuditEntry }) {
  const t = useTranslations('admin-audit');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold">{entry.action}</p>
          <p className="text-sm text-text-muted">
            {format.dateTime(new Date(entry.created_at), {
              dateStyle: 'medium',
              timeStyle: 'medium',
            })}
            {' · '}
            {entry.actor?.display_name ?? t('actorUnknown')}
            {' · '}
            {entry.target_type}
            {entry.target_id ? ` ${entry.target_id}` : ''}
          </p>
          {entry.ip_prefix ? <Badge tone="neutral">{entry.ip_prefix}</Badge> : null}
        </div>
        <Button
          variant="secondary"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t('hideDetails') : t('showDetails')}
          <span className="sr-only"> {entry.action}</span>
        </Button>
      </div>
      {open ? (
        <div id={panel} className="mt-3 overflow-x-auto">
          <SnapshotDiff entry={entry} />
        </div>
      ) : null}
    </li>
  );
}

/** `/admin/audit`: read-only audit log with filters, a before/after diff and CSV export. */
export function AuditPage() {
  const t = useTranslations('admin-audit');
  const [draft, setDraft] = useState<AuditFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const log = useInfiniteQuery({
    queryKey: auditKey(applied),
    queryFn: ({ pageParam, signal }) => listAudit(applied, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = log.data?.pages.flatMap((page) => page.items) ?? [];

  const field = (key: keyof AuditFilters) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) =>
      setDraft((current) => ({ ...current, [key]: event.target.value })),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
  }

  async function download() {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await exportAudit(applied);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'audit.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(
        error instanceof ApiError && error.code === 'export_too_large'
          ? t('export.tooLarge')
          : t('export.failed'),
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <AdminSection path="audit">
      <AdminPageHeader title={t('title')} />
      <form
        onSubmit={submit}
        className="mt-4 grid gap-3 sm:grid-cols-2"
        aria-label={t('filters.title')}
      >
        <Input label={t('filters.actor')} {...field('actor_id')} />
        <Input label={t('filters.action')} {...field('action')} />
        <Input label={t('filters.targetType')} {...field('target_type')} />
        <Input label={t('filters.targetId')} {...field('target_id')} />
        <Input type="date" label={t('filters.from')} {...field('from')} />
        <Input type="date" label={t('filters.to')} {...field('to')} />
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit">{t('filters.apply')}</Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setDraft(EMPTY_FILTERS);
              setApplied(EMPTY_FILTERS);
            }}
          >
            {t('filters.reset')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void download()}
            disabled={exporting}
          >
            {t('export.button')}
          </Button>
        </div>
      </form>
      <div className="mt-2" role="status">
        {exportError ? <Callout variant="critical" title={exportError} /> : null}
      </div>
      <div className="mt-4" aria-live="polite">
        {log.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
        {log.isError ? (
          <Callout variant="critical" title={t('loadFailed')}>
            <Button variant="secondary" onClick={() => void log.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : null}
        {log.isSuccess && items.length === 0 ? (
          <EmptyState illustration="/illustrations/admin.svg" title={t('empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-2">
            {items.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        ) : null}
        {log.hasNextPage ? (
          <div className="mt-4">
            <Button
              variant="secondary"
              onClick={() => void log.fetchNextPage()}
              disabled={log.isFetchingNextPage}
            >
              {t('loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}

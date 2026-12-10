'use client';

import { Button, Callout, EmptyState, Input, Select, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { ADMIN_TD, ADMIN_TH, ADMIN_TR, AdminPageHeader, AdminTable } from '../admin-shell/ui';

import { exportInsights, fetchInsights, insightsKey } from './client';
import {
  EMPTY_FILTERS,
  type InsightFilters,
  type InsightRow,
  type WeekTotal,
  weeklyTotals,
} from './schemas';

const ALL = '__all__';

function WeeklyChart({ totals }: { totals: WeekTotal[] }) {
  const t = useTranslations('park-insights');
  const format = useFormatter();
  const max = Math.max(1, ...totals.map((w) => w.visits));
  const barWidth = 28;
  const gap = 8;
  const height = 120;
  const width = totals.length * (barWidth + gap) + gap;
  return (
    <figure className="overflow-x-auto">
      <svg
        role="img"
        aria-label={t('chart.label')}
        width={width}
        height={height + 24}
        className="text-brand"
      >
        {totals.map((week, index) => {
          const barHeight = Math.max(2, Math.round((week.visits / max) * height));
          const x = gap + index * (barWidth + gap);
          return (
            <g key={week.week_start}>
              <title>
                {t('chart.bar', {
                  week: format.dateTime(new Date(week.week_start), { dateStyle: 'medium' }),
                  visits: week.visits,
                })}
              </title>
              <rect
                x={x}
                y={height - barHeight}
                width={barWidth}
                height={barHeight}
                fill="currentColor"
              />
              <text x={x + barWidth / 2} y={height + 16} textAnchor="middle" fontSize="10" fill="currentColor">
                {week.visits}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-sm text-text-muted">{t('chart.caption')}</figcaption>
    </figure>
  );
}

function InsightsTable({ rows }: { rows: InsightRow[] }) {
  const t = useTranslations('park-insights');
  const format = useFormatter();
  return (
    <AdminTable>
        <caption className="sr-only">{t('table.caption')}</caption>
        <thead>
          <tr>
            <th scope="col" className={ADMIN_TH}>{t('table.week')}</th>
            <th scope="col" className={ADMIN_TH}>{t('table.area')}</th>
            <th scope="col" className={ADMIN_TH}>{t('table.trail')}</th>
            <th scope="col" className={`${ADMIN_TH} text-right`}>{t('table.visits')}</th>
            <th scope="col" className={`${ADMIN_TH} text-right`}>{t('table.users')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.week_start}-${row.area_id}-${row.trail_id}`} className={ADMIN_TR}>
              <th scope="row" className={`${ADMIN_TD} font-medium`}>
                {format.dateTime(new Date(row.week_start), { dateStyle: 'medium' })}
              </th>
              <td className={ADMIN_TD}>{row.area_name ?? t('unknown')}</td>
              <td className={ADMIN_TD}>{row.trail_name ?? t('unknown')}</td>
              <td className={`${ADMIN_TD} text-right`}>{row.visits}</td>
              <td className={`${ADMIN_TD} text-right`}>{row.users}</td>
            </tr>
          ))}
        </tbody>
      </AdminTable>
  );
}

/** `/admin/insights`: anonymous weekly usage of the trails of the viewer's protected areas. */
export function InsightsPage() {
  const t = useTranslations('park-insights');
  const [draft, setDraft] = useState<InsightFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<InsightFilters>(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);

  const insights = useQuery({
    queryKey: insightsKey(applied),
    queryFn: ({ signal }) => fetchInsights(applied, signal),
  });
  // The unfiltered list gives the areas to choose from.
  const everything = useQuery({
    queryKey: insightsKey(EMPTY_FILTERS),
    queryFn: ({ signal }) => fetchInsights(EMPTY_FILTERS, signal),
  });
  const areas = new Map<string, string>();
  for (const row of everything.data?.items ?? []) {
    areas.set(row.area_id, row.area_name ?? t('unknown'));
  }
  const areaOptions = [
    { value: ALL, label: t('filters.allAreas') },
    ...[...areas.entries()].map(([value, label]) => ({ value, label })),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
  }

  async function download() {
    setExporting(true);
    setExportFailed(false);
    try {
      const blob = await exportInsights(applied);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'park-insights.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  }

  const items = insights.data?.items ?? [];
  return (
    <AdminSection path="insights">
      <AdminPageHeader title={t('title')} description={t('intro', { min: insights.data?.min_users ?? 10 })} />
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-3" aria-label={t('filters.title')}>
        <Select
          label={t('filters.area')}
          options={areaOptions}
          value={draft.area_id || ALL}
          onValueChange={(value) => setDraft((d) => ({ ...d, area_id: value === ALL ? '' : value }))}
        />
        <Input
          type="date"
          label={t('filters.from')}
          value={draft.from}
          onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
        />
        <Input
          type="date"
          label={t('filters.to')}
          value={draft.to}
          onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
        />
        <div className="flex flex-wrap gap-2 sm:col-span-3">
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
          <Button type="button" variant="secondary" onClick={() => void download()} disabled={exporting}>
            {t('export.button')}
          </Button>
        </div>
      </form>
      <div className="mt-2" role="status">
        {exportFailed ? <Callout variant="critical" title={t('export.failed')} /> : null}
      </div>
      <div className="mt-4 flex flex-col gap-6" aria-live="polite">
        {insights.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
        {insights.isError ? (
          <Callout variant="critical" title={t('loadFailed')}>
            <Button variant="secondary" onClick={() => void insights.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : null}
        {insights.isSuccess && items.length === 0 ? (
          <EmptyState illustration="/illustrations/admin.svg" title={t('empty')} description={t('emptyHint', { min: insights.data.min_users })} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <>
            <WeeklyChart totals={weeklyTotals(items)} />
            <InsightsTable rows={items} />
          </>
        ) : null}
      </div>
    </AdminSection>
  );
}

'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GeoJSONSource } from 'maplibre-gl';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';

import { areasKey, listEditableAreas } from '@/features/admin-area-rules/api';
import { MapView, useMap, useMapLayer } from '@/features/map';
import { ApiError } from '@/lib/api';

import { AdminSection } from '../admin-shell/AdminSection';

import {
  type AdminReport,
  exportReports,
  listReports,
  MAX_NOTE,
  REPORT_STATUSES,
  type ReportFilters,
  type ReportStatus,
  reportsKey,
  type StatusFilter,
  updateReport,
} from './client';

const SOURCE = 'admin-marking-reports';
const FIELD =
  'min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-text';

function Points({ reports, selectedId }: { reports: AdminReport[]; selectedId: string | null }) {
  const { map, styleVersion } = useMap();
  useMapLayer({
    id: SOURCE,
    group: 'admin-marking-reports',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${SOURCE}-dot`,
        type: 'circle',
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 10, 7],
          'circle-color': '#C2410C',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      },
    ],
  });
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: reports.map((report) => ({
        type: 'Feature',
        properties: { id: report.id, selected: report.id === selectedId },
        geometry: report.geometry,
      })),
    });
  }, [map, styleVersion, reports, selectedId]);
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const chosen = reports.find((report) => report.id === selectedId);
    if (chosen) map.easeTo({ center: chosen.geometry.coordinates, animate: false });
  }, [map, styleVersion, reports, selectedId]);
  return null;
}

function ReportCard({
  report,
  selected,
  onSelect,
}: {
  report: AdminReport;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('marking-reports');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const statusId = useId();
  const noteId = useId();
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [note, setNote] = useState(report.note ?? '');
  const [saved, setSaved] = useState(false);
  const [lon, lat] = report.geometry.coordinates;

  const save = useMutation({
    mutationFn: () => updateReport(report.id, { status, note: note.trim() || null }),
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'marking-reports'] });
    },
    onError: () => setSaved(false),
  });

  const day = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeZone: 'UTC' });
  const error =
    save.error instanceof ApiError && save.error.status === 403
      ? t('admin.saveForbidden')
      : save.isError
        ? t('admin.saveError')
        : null;

  return (
    <li
      data-selected={selected}
      className={`rounded-md border p-3 ${selected ? 'border-primary' : 'border-border'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{t(`kinds.${report.kind}`)}</h3>
        <Badge>{t(`statuses.${report.status}`)}</Badge>
      </div>
      <dl className="mt-2 grid gap-1 text-sm">
        <div>
          <dt className="inline font-medium">{t('admin.trail')}: </dt>
          <dd className="inline">{report.trail_name ?? t('admin.unknown')}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('admin.observedOn')}: </dt>
          <dd className="inline">{day(report.observed_on)}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('admin.reportedOn')}: </dt>
          <dd className="inline">{day(report.created_at)}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('admin.text')}: </dt>
          <dd className="inline">{report.text ?? t('admin.unknown')}</dd>
        </div>
        <div>{t('admin.photos', { count: report.photos_count })}</div>
        <div>{t('admin.position', { lat: lat.toFixed(5), lon: lon.toFixed(5) })}</div>
      </dl>
      <Button variant="secondary" className="mt-2 min-h-11" onClick={onSelect}>
        {t('admin.showOnMap')}
      </Button>
      <form
        className="mt-3 grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          save.mutate();
        }}
      >
        <label htmlFor={statusId} className="text-sm font-medium">
          {t('admin.status')}
        </label>
        <select
          id={statusId}
          className={FIELD}
          value={status}
          onChange={(event) => setStatus(event.target.value as ReportStatus)}
        >
          {REPORT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`statuses.${value}`)}
            </option>
          ))}
        </select>
        <label htmlFor={noteId} className="text-sm font-medium">
          {t('admin.note')}
        </label>
        <textarea
          id={noteId}
          className={FIELD}
          rows={2}
          maxLength={MAX_NOTE}
          value={note}
          aria-describedby={`${noteId}-hint`}
          onChange={(event) => setNote(event.target.value)}
        />
        <p id={`${noteId}-hint`} className="text-sm text-text-muted">
          {t('admin.noteHint', { max: MAX_NOTE })}
        </p>
        <Button type="submit" className="min-h-11" disabled={save.isPending}>
          {save.isPending ? t('admin.saving') : t('admin.save')}
        </Button>
        <div role="status">
          {saved ? <p className="text-sm">{t('admin.saved')}</p> : null}
          {error ? <Callout variant="critical" title={error} /> : null}
        </div>
      </form>
    </li>
  );
}

export function MarkingReportsPage() {
  const t = useTranslations('marking-reports');
  const statusId = useId();
  const areaId = useId();
  const [filters, setFilters] = useState<ReportFilters>({ status: 'open', areaId: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  const reports = useQuery({
    queryKey: reportsKey(filters),
    queryFn: ({ signal }) => listReports(filters, signal),
  });
  const areas = useQuery({
    queryKey: areasKey,
    queryFn: ({ signal }) => listEditableAreas(signal),
  });
  const items = useMemo(() => reports.data?.items ?? [], [reports.data]);

  async function download(format: 'geojson' | 'csv') {
    setExporting(true);
    setExportError(false);
    try {
      const blob = await exportReports(format, filters);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `marking-reports.${format === 'geojson' ? 'geojson' : 'csv'}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <AdminSection path="marking-reports">
      <div className="grid gap-4">
        <header>
          <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
          <p className="mt-1 text-sm text-text-muted">{t('admin.intro')}</p>
        </header>

        <form className="flex flex-wrap items-end gap-3" aria-label={t('admin.filters.label')}>
          <div className="grid gap-1">
            <label htmlFor={statusId} className="text-sm font-medium">
              {t('admin.filters.status')}
            </label>
            <select
              id={statusId}
              className={FIELD}
              value={filters.status}
              onChange={(event) =>
                setFilters({ ...filters, status: event.target.value as StatusFilter })
              }
            >
              <option value="all">{t('admin.filters.all')}</option>
              {REPORT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`statuses.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={areaId} className="text-sm font-medium">
              {t('admin.filters.area')}
            </label>
            <select
              id={areaId}
              className={FIELD}
              value={filters.areaId}
              onChange={(event) => setFilters({ ...filters, areaId: event.target.value })}
            >
              <option value="">{t('admin.filters.allAreas')}</option>
              {(areas.data?.items ?? []).map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}
                </option>
              ))}
            </select>
          </div>
        </form>

        <section aria-label={t('admin.export.label')} className="grid gap-2">
          <h2 className="text-lg font-semibold">{t('admin.export.label')}</h2>
          <p className="text-sm text-text-muted">{t('admin.export.hint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="min-h-11"
              disabled={exporting}
              onClick={() => void download('geojson')}
            >
              {t('admin.export.geojson')}
            </Button>
            <Button
              variant="secondary"
              className="min-h-11"
              disabled={exporting}
              onClick={() => void download('csv')}
            >
              {t('admin.export.csv')}
            </Button>
          </div>
          <div role="status">
            {exporting ? <p className="text-sm">{t('admin.export.working')}</p> : null}
            {exportError ? <Callout variant="critical" title={t('admin.export.failed')} /> : null}
          </div>
        </section>

        <div aria-live="polite" className="grid gap-4">
          {reports.isPending ? <Skeleton className="h-32" label={t('admin.loading')} /> : null}
          {reports.isError ? (
            <Callout variant="critical" title={t('admin.loadError')}>
              <Button variant="secondary" onClick={() => void reports.refetch()}>
                {t('admin.retry')}
              </Button>
            </Callout>
          ) : null}
          {reports.isSuccess ? (
            <>
              <p className="text-sm font-medium">{t('admin.count', { count: items.length })}</p>
              {items.length === 0 ? (
                <EmptyState title={t('admin.empty')} headingLevel={2} />
              ) : (
                <>
                  <div
                    role="group"
                    aria-label={t('admin.map')}
                    className="h-80 overflow-hidden rounded-md border border-border"
                  >
                    <MapView className="h-full">
                      <Points reports={items} selectedId={selectedId} />
                    </MapView>
                  </div>
                  <ul aria-label={t('admin.list')} className="grid gap-3">
                    {items.map((report) => (
                      <ReportCard
                        key={report.id}
                        report={report}
                        selected={report.id === selectedId}
                        onSelect={() => setSelectedId(report.id)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </AdminSection>
  );
}

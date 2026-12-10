'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { UnknownValue } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';
import { formatLength, splitDuration } from '@/features/trail-page/format';

import { type CompareColumn, columnName } from './columns';
import { startOf, straightLineMeters } from './metrics';

const SAC = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;
const HUT = new Set(['alpine_hut', 'wilderness_hut']);
const WATER = new Set(['spring', 'drinking_water']);

/** Rows of places along the trail, written as a count and the names of the places. */
function placesOf(trail: TrailDetail, categories: Set<string>): string[] {
  return trail.pois
    .filter((poi) => categories.has(poi.category))
    .sort((a, b) => a.distance_along_m - b.distance_along_m)
    .map((poi) => poi.name ?? '');
}

/** The criteria are the same for every trail, in the same order. Nothing is ranked. */
export function CompareTable({
  columns,
  userPoint = null,
}: {
  columns: CompareColumn[];
  /** `[lon, lat]` of the visitor, only when they allowed the location. */
  userPoint?: [number, number] | null;
}) {
  const t = useTranslations('trail-compare');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const unknown = <UnknownValue label={t('unknown')} />;
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const meters = (value: number | null) =>
    value === null ? unknown : t('meters', { value: number(Math.round(value)) });

  const places = (trail: TrailDetail, categories: Set<string>): ReactNode => {
    const names = placesOf(trail, categories);
    if (names.length === 0) return t('noneKnown');
    const named = names.filter(Boolean);
    return named.length > 0
      ? t('placesWithNames', { count: names.length, names: named.join(', ') })
      : t('placesCount', { count: names.length });
  };

  const rows: { key: string; label: string; cell: (trail: TrailDetail) => ReactNode }[] = [
    {
      key: 'length',
      label: t('rows.length'),
      cell: (trail) => (trail.length_m === null ? unknown : formatLength(trail.length_m, number)),
    },
    { key: 'ascent', label: t('rows.ascent'), cell: (trail) => meters(trail.ascent_m) },
    { key: 'descent', label: t('rows.descent'), cell: (trail) => meters(trail.descent_m) },
    {
      key: 'duration',
      label: t('rows.duration'),
      cell: (trail) =>
        trail.duration_s === null ? unknown : t('duration', splitDuration(trail.duration_s)),
    },
    {
      key: 'effort',
      label: t('rows.effort'),
      cell: (trail) =>
        trail.effort === null ? unknown : t('effortValue', { value: trail.effort }),
    },
    {
      key: 'sac',
      label: t('rows.sac'),
      cell: (trail) => {
        const sac = SAC.find((value) => value === trail.sac_scale_max);
        return sac ? `${sac} · ${t(`sac.${sac}`)}` : unknown;
      },
    },
    {
      key: 'marking',
      label: t('rows.marking'),
      cell: (trail) => (trail.marking ? markingLabel(trail.marking, locale) : unknown),
    },
    {
      key: 'loop',
      label: t('rows.loop'),
      cell: (trail) =>
        trail.is_loop === null ? unknown : trail.is_loop ? t('loop.yes') : t('loop.no'),
    },
    { key: 'huts', label: t('rows.huts'), cell: (trail) => places(trail, HUT) },
    { key: 'water', label: t('rows.water'), cell: (trail) => places(trail, WATER) },
    {
      key: 'areas',
      label: t('rows.areas'),
      cell: (trail) => {
        const names = trail.areas
          .filter((area) => area.kind === 'protected_area' && area.name)
          .map((area) => area.name);
        return names.length > 0 ? names.join(', ') : t('noneKnown');
      },
    },
    { key: 'maxEle', label: t('rows.maxEle'), cell: (trail) => meters(trail.max_ele_m) },
  ];
  if (userPoint) {
    rows.push({
      key: 'distanceToStart',
      label: t('rows.distanceToStart'),
      cell: (trail) => {
        const start = startOf(trail);
        return start ? formatLength(straightLineMeters(userPoint, start), number) : unknown;
      },
    });
  }

  const missing = (column: CompareColumn): ReactNode => {
    switch (column.state.kind) {
      case 'loading':
        return t('loading');
      case 'error':
        return t('columnError');
      default:
        return unknown;
    }
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
        <caption className="sr-only">{t('tableCaption')}</caption>
        <thead>
          <tr>
            <td className="p-2" />
            {columns.map((column) => (
              <th
                key={column.slug}
                scope="col"
                className="min-w-40 border-b border-border p-2 align-bottom text-base font-semibold"
              >
                {column.state.kind === 'ok' ? (
                  <Link
                    href={`/trails/${encodeURIComponent(column.slug)}`}
                    className="inline-flex min-h-11 items-center underline"
                  >
                    {columnName(column)}
                  </Link>
                ) : (
                  <span>{columnName(column)}</span>
                )}
                {column.state.kind === 'retired' ? (
                  <span className="block text-sm font-normal text-text-muted">{t('retired')}</span>
                ) : null}
                {column.state.kind === 'missing' ? (
                  <span className="block text-sm font-normal text-text-muted">{t('notFound')}</span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-border">
              <th scope="row" className="p-2 font-medium text-text-muted">
                {row.label}
              </th>
              {columns.map((column) => (
                <td key={column.slug} className="p-2">
                  {column.state.kind === 'ok' ? row.cell(column.state.trail) : missing(column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

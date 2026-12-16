'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import {
  ClockIcon,
  DropIcon,
  HutIcon,
  MarkingBadge,
  MountainIcon,
  PinIcon,
  RouteIcon,
  RulerIcon,
  TrendDownIcon,
  TrendUpIcon,
  UnknownValue,
} from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';
import { EffortDot } from '@/features/explore/TrailCard';
import { formatDurationRange, formatLength } from '@/features/trail-page/format';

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
  const te = useTranslations('explore');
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

  const rows: {
    key: string;
    label: string;
    icon?: ReactNode;
    cell: (trail: TrailDetail) => ReactNode;
  }[] = [
    {
      key: 'length',
      label: t('rows.length'),
      icon: <RulerIcon size={16} />,
      cell: (trail) => (trail.length_m === null ? unknown : formatLength(trail.length_m, number)),
    },
    { key: 'ascent', label: t('rows.ascent'), icon: <TrendUpIcon size={16} />, cell: (trail) => meters(trail.ascent_m) },
    { key: 'descent', label: t('rows.descent'), icon: <TrendDownIcon size={16} />, cell: (trail) => meters(trail.descent_m) },
    {
      key: 'duration',
      label: t('rows.duration'),
      icon: <ClockIcon size={16} />,
      cell: (trail) =>
        trail.duration_s === null ? unknown : formatDurationRange(trail.duration_s),
    },
    {
      key: 'effort',
      label: t('rows.effort'),
      icon: <MountainIcon size={16} />,
      cell: (trail) =>
        trail.effort === null ? (
          unknown
        ) : (
          <span className="inline-flex items-center gap-2">
            <EffortDot level={trail.effort} />
            {trail.effort >= 1 && trail.effort <= 4
              ? te(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
              : t('effortValue', { value: trail.effort })}
          </span>
        ),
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
      cell: (trail) =>
        trail.marking ? (
          <span className="inline-flex items-center gap-2">
            <MarkingBadge
              marking={trail.marking}
              label={markingLabel(trail.marking, locale)}
              size="sm"
              showLabel={false}
            />
            {markingLabel(trail.marking, locale)}
          </span>
        ) : (
          unknown
        ),
    },
    {
      key: 'loop',
      label: t('rows.loop'),
      icon: <RouteIcon size={16} />,
      cell: (trail) =>
        trail.is_loop === null ? unknown : trail.is_loop ? t('loop.yes') : t('loop.no'),
    },
    { key: 'huts', label: t('rows.huts'), icon: <HutIcon size={16} />, cell: (trail) => places(trail, HUT) },
    { key: 'water', label: t('rows.water'), icon: <DropIcon size={16} />, cell: (trail) => places(trail, WATER) },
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
    { key: 'maxEle', label: t('rows.maxEle'), icon: <MountainIcon size={16} />, cell: (trail) => meters(trail.max_ele_m) },
  ];
  if (userPoint) {
    rows.push({
      key: 'distanceToStart',
      label: t('rows.distanceToStart'),
      icon: <PinIcon size={16} />,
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
            <td className="sticky -left-px z-10 bg-bg p-2" />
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
              <th
                scope="row"
                className="sticky -left-px z-10 max-w-32 bg-bg p-2 font-medium text-text-muted sm:max-w-none"
              >
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-flex w-4 shrink-0 justify-center text-brand">
                    {row.icon}
                  </span>
                  {row.label}
                </span>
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

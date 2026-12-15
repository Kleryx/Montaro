'use client';

import {
  BusIcon,
  ClockIcon,
  DotIcon,
  DropIcon,
  EyeIcon,
  HutIcon,
  MARKING_FILL,
  MountainIcon,
  ParkingIcon,
  RulerIcon,
  TentIcon,
  TrendDownIcon,
  TrendUpIcon,
  WavesIcon,
} from '@montaro/ui';
import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { memo, useMemo } from 'react';

import { Link } from '@/i18n/navigation';

import type { TrailDetail, TrailSegment } from './api';
import { useTrailPage } from './context';
import { formatLength, splitDuration } from './format';

const linkClass = 'inline-flex min-h-11 items-center underline';

/** The parent trail (for a stage) and the stages (for a parent trail). */
export function TrailRelations({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  if (!trail.parent && trail.stages.length === 0) return null;
  return (
    <section aria-labelledby="trail-relations-title" className="flex flex-col gap-2">
      <h2 id="trail-relations-title" className="text-xl font-semibold">
        {trail.parent ? t('relations.parentTitle') : t('relations.stagesTitle')}
      </h2>
      {trail.parent ? (
        <Link href={`/trails/${encodeURIComponent(trail.parent.slug)}`} className={linkClass}>
          {t('relations.parentLink', { name: trail.parent.name })}
        </Link>
      ) : null}
      {trail.stages.length > 0 ? (
        <ol className="flex flex-col">
          {trail.stages.map((stage) => (
            <li key={stage.slug}>
              <Link href={`/trails/${encodeURIComponent(stage.slug)}`} className={linkClass}>
                {stage.stage_number === null
                  ? stage.name
                  : t('relations.stage', { number: stage.stage_number, name: stage.name })}
                {' · '}
                {stage.length_m === null
                  ? t('unknown')
                  : formatLength(stage.length_m, (value, options) => format.number(value, options))}
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

/** The line of the timeline: the marking colour, spruce when the colour is not known. */
function timelineColor(trail: TrailDetail): string {
  const color = trail.marking?.color;
  return color && color !== 'unknown' && color !== 'other'
    ? MARKING_FILL[color]
    : 'var(--mt-brand)';
}

/**
 * The places along the trail as a vertical timeline (#604): distance from the start on the left,
 * a line in the marking colour with the number of the map marker, then name and altitude.
 */
/** Stretches shorter than this between two places are not described. */
const MIN_SEGMENT_M = 50;

interface PoiRowData {
  key: string;
  distance: number | null;
  mark: string;
  poi: TrailDetail['pois'][number] | null;
  name: string;
}

export function PoiList({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { highlightDistance, direction, activePoiId, setActivePoiId, selectPoi } = useTrailPage();
  const pois = useMemo(
    () => [...trail.pois].sort((a, b) => a.distance_along_m - b.distance_along_m),
    [trail.pois],
  );
  // One stretch per pair of consecutive rows, in the same order (start, POIs by distance, end).
  const segments = useMemo(
    () => (trail.segments.length === pois.length + 1 ? trail.segments : []),
    [trail.segments, pois.length],
  );
  const rows = useMemo<PoiRowData[]>(
    () => [
      {
        key: 'start',
        distance: 0,
        mark: t('map.startShort'),
        poi: null,
        name: trail.from_name ?? t('map.start'),
      },
      ...pois.map((poi, index) => ({
        key: poi.id,
        distance: poi.distance_along_m,
        mark: String(index + 1),
        poi,
        // A place without a name is called by its kind ("Izvor"), never "unknown".
        name: poi.name ?? t(`pois.category.${poiCategory(poi.category)}`),
      })),
      {
        key: 'end',
        distance: trail.length_m,
        mark: t('map.endShort'),
        poi: null,
        name: trail.to_name ?? t('map.end'),
      },
    ],
    [t, pois, trail.from_name, trail.to_name, trail.length_m],
  );
  const color = timelineColor(trail);
  if (trail.pois.length === 0) return null;
  return (
    <section aria-labelledby="trail-pois-title" className="flex flex-col gap-2">
      <h2 id="trail-pois-title" className="text-xl font-semibold">
        {t('pois.title')}
      </h2>
      <ol aria-label={t('pois.timeline')} className="flex flex-col">
        {rows.map((row, index) => (
          <PoiRow
            key={row.key}
            row={row}
            first={index === 0}
            last={index === rows.length - 1}
            active={row.poi !== null && activePoiId === row.poi.id}
            color={color}
            segment={segments[index]}
            reversed={direction === 'reverse'}
            highlightDistance={highlightDistance}
            setActivePoiId={setActivePoiId}
            selectPoi={selectPoi}
          />
        ))}
      </ol>
    </section>
  );
}

/**
 * One row of the timeline. Memoized: a trail like EuroVelo 6 has hundreds of places, and the page
 * state changes on every pointer move, but only the row that becomes (in)active must be rendered.
 */
const PoiRow = memo(function PoiRow({
  row,
  first,
  last,
  active,
  color,
  segment,
  reversed,
  highlightDistance,
  setActivePoiId,
  selectPoi,
}: {
  row: PoiRowData;
  first: boolean;
  last: boolean;
  active: boolean;
  color: string;
  segment: TrailSegment | undefined;
  reversed: boolean;
  highlightDistance: (meters: number | null) => void;
  setActivePoiId: (id: string | null) => void;
  selectPoi: (id: string) => void;
}) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const poi = row.poi;
  const length = (meters: number) =>
    formatLength(meters, (value, options) => format.number(value, options));
  const distance = row.distance === null ? t('unknown') : length(row.distance);
  const enter = (item: NonNullable<PoiRowData['poi']>) => {
    highlightDistance(item.distance_along_m);
    setActivePoiId(item.id);
  };
  const leave = () => {
    highlightDistance(null);
    setActivePoiId(null);
  };
  return (
    <li
      id={poi ? `trail-poi-${poi.id}` : undefined}
      data-active={active ? 'true' : undefined}
      className="grid scroll-mt-24 grid-cols-[4.5rem_2rem_minmax(0,1fr)] gap-x-3 rounded-md data-[active=true]:bg-surface-muted data-[active=true]:outline-2 data-[active=true]:outline-offset-2 data-[active=true]:outline-brand"
      onMouseEnter={poi ? () => enter(poi) : undefined}
      onMouseLeave={poi ? leave : undefined}
      onFocus={poi ? () => enter(poi) : undefined}
      onBlur={poi ? leave : undefined}
    >
      <span className="pt-3 text-right text-sm font-semibold tabular-nums">
        {distance}
        <span className="sr-only"> {t('pois.fromStartShort')}</span>
      </span>
      <span aria-hidden="true" className="relative flex justify-center">
        <span
          className={`absolute left-1/2 w-1 -translate-x-1/2 ${first ? 'top-5' : 'top-0'} ${last ? 'h-5' : 'bottom-0'}`}
          style={{ backgroundColor: color }}
        />
        <span className="relative mt-2 flex size-7 items-center justify-center rounded-full border-2 border-surface bg-brand text-xs font-bold text-on-brand">
          {row.mark}
        </span>
      </span>
      <div className="flex min-w-0 flex-col pb-3">
        {poi ? (
          <Link
            href={`/places/${encodeURIComponent(poi.id)}`}
            className="inline-flex min-h-11 items-center gap-2 font-medium no-underline"
          >
            <span aria-hidden="true">{poiIcon(poi.category)}</span>
            <span className="underline">{row.name}</span>
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center font-medium">{row.name}</span>
        )}
        {poi ? (
          <button
            type="button"
            onClick={() => selectPoi(poi.id)}
            aria-label={t('pois.showOnMapNamed', { name: row.name })}
            className="mt-press inline-flex min-h-11 w-fit items-center rounded-control px-2 text-sm font-semibold text-brand underline hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t('pois.showOnMap')}
          </button>
        ) : null}
        {poi ? (
          <span className="text-sm text-text-muted">
            {/* An unnamed place already shows its kind as its name. */}
            {[
              poi.name ? t(`pois.category.${poiCategory(poi.category)}`) : null,
              poi.ele_m === null ? null : `${format.number(Math.round(poi.ele_m))} m`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ) : null}
        {last ? null : <SegmentInfo segment={segment} reversed={reversed} />}
      </div>
    </li>
  );
});

/**
 * The stretch to the next place (#634): estimated walking time, length, ascent and descent. The
 * time is an estimate (DIN 33466), never a promise; without elevation data it says so.
 */
function SegmentInfo({
  segment,
  reversed,
}: {
  segment: TrailSegment | undefined;
  reversed: boolean;
}) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  // A stretch of a few metres (two places side by side) says nothing useful: "0 min · 1 m".
  if (!segment || segment.length_m < MIN_SEGMENT_M) return null;
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const seconds = reversed ? segment.duration_reverse_s : segment.duration_s;
  const ascent = reversed ? segment.descent_m : segment.ascent_m;
  const descent = reversed ? segment.ascent_m : segment.descent_m;
  const split = seconds === null ? null : splitDuration(seconds);
  const time =
    split === null
      ? t(`segments.unknown.${segment.unknown_reason ?? 'missing_profile'}`)
      : split.hours === 0
        ? t('segments.durationMinutes', { minutes: split.minutes })
        : t('segments.duration', split);
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 rounded-md bg-surface-muted px-2 py-1 text-sm text-text-muted">
      <span className="sr-only">{t('segments.toNext')} </span>
      <span
        className={`inline-flex items-center gap-1 ${split === null ? 'italic' : 'font-semibold text-text'}`}
      >
        <span aria-hidden="true" className="inline-flex">
          <ClockIcon size={14} />
        </span>
        {time}
      </span>
      <span className="inline-flex items-center gap-1 tabular-nums">
        <RulerIcon size={14} />
        {formatLength(segment.length_m, number)}
      </span>
      {ascent !== null ? (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <TrendUpIcon size={14} />
          {number(ascent)} m
        </span>
      ) : null}
      {descent !== null ? (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <TrendDownIcon size={14} />
          {number(descent)} m
        </span>
      ) : null}
    </p>
  );
}

const CATEGORIES = [
  'peak',
  'saddle',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'camp_site',
  'spring',
  'drinking_water',
  'viewpoint',
  'waterfall',
  'cave_entrance',
  'lake',
  'parking',
  'bus_stop',
] as const;
type Category = (typeof CATEGORIES)[number] | 'other';

export function poiCategory(category: string): Category {
  return (CATEGORIES as readonly string[]).includes(category) ? (category as Category) : 'other';
}

const ICONS: Partial<Record<Category, ReactNode>> = {
  peak: <MountainIcon size={18} />,
  saddle: <MountainIcon size={18} />,
  alpine_hut: <HutIcon size={18} />,
  wilderness_hut: <HutIcon size={18} />,
  shelter: <HutIcon size={18} />,
  camp_site: <TentIcon size={18} />,
  spring: <DropIcon size={18} />,
  drinking_water: <DropIcon size={18} />,
  viewpoint: <EyeIcon size={18} />,
  waterfall: <WavesIcon size={18} />,
  lake: <WavesIcon size={18} />,
  parking: <ParkingIcon size={18} />,
  bus_stop: <BusIcon size={18} />,
};

export function poiIcon(category: string): ReactNode {
  return ICONS[poiCategory(category)] ?? <DotIcon size={18} />;
}

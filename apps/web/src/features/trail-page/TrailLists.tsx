'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';
import { formatLength } from './format';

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

/** Places along the trail, in order of distance from the start, numbered like the map markers. */
export function PoiList({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const { highlightDistance } = useTrailPage();
  if (trail.pois.length === 0) return null;
  const pois = [...trail.pois].sort((a, b) => a.distance_along_m - b.distance_along_m);
  const length = (meters: number) =>
    formatLength(meters, (value, options) => format.number(value, options));
  return (
    <section aria-labelledby="trail-pois-title" className="flex flex-col gap-2">
      <h2 id="trail-pois-title" className="text-xl font-semibold">
        {t('pois.title')}
      </h2>
      <ol className="flex flex-col divide-y divide-border">
        {pois.map((poi, index) => (
          <li
            key={poi.id}
            className="flex flex-col gap-0.5 py-2"
            onMouseEnter={() => highlightDistance(poi.distance_along_m)}
            onMouseLeave={() => highlightDistance(null)}
            onFocus={() => highlightDistance(poi.distance_along_m)}
            onBlur={() => highlightDistance(null)}
          >
            <Link
              href={`/places/${encodeURIComponent(poi.id)}`}
              className="inline-flex min-h-11 items-center gap-2 font-medium underline"
            >
              <span aria-hidden="true" className="no-underline">
                {index + 1}.
              </span>
              <span aria-hidden="true" className="no-underline">
                {poiIcon(poi.category)}
              </span>
              <span>{poi.name ?? t('unknown')}</span>
            </Link>
            <span className="text-sm text-text-muted">
              {t(`pois.category.${poiCategory(poi.category)}`)}
              {' · '}
              {t('pois.fromStart', { distance: length(poi.distance_along_m) })}
              {' · '}
              {poi.ele_m === null
                ? `${t('pois.altitude')}: ${t('unknown')}`
                : `${t('pois.altitude')}: ${format.number(Math.round(poi.ele_m))} m`}
            </span>
          </li>
        ))}
      </ol>
    </section>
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
  'train_station',
  'bus_stop',
] as const;
type Category = (typeof CATEGORIES)[number] | 'other';

function poiCategory(category: string): Category {
  return (CATEGORIES as readonly string[]).includes(category) ? (category as Category) : 'other';
}

const ICONS: Partial<Record<Category, string>> = {
  peak: '▲',
  saddle: '⌄',
  alpine_hut: '⌂',
  wilderness_hut: '⌂',
  shelter: '⌂',
  camp_site: '△',
  spring: '◇',
  drinking_water: '◇',
  viewpoint: '◉',
  waterfall: '≋',
  lake: '≈',
  parking: 'P',
  train_station: 'T',
  bus_stop: 'B',
};

function poiIcon(category: string): string {
  return ICONS[poiCategory(category)] ?? '•';
}

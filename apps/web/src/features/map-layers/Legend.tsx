'use client';

import { getLegendEntries, type LegendEntry } from '@montaro/map-style';
import { MARKING_COLORS, type Marking, markingLabel } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';

import { AVALANCHE_GROUP, AVALANCHE_LEGEND } from './avalanche/AvalancheLayer';
import { SHADOW_GROUP } from '@/features/map-terrain';
import { HUT_CATEGORIES, HUT_STATUS_COLORS } from './huts/HutStatusLayer';
import { POI_ICON_SVG } from './poiIcons';
import { PHOTOS_GROUP, PHOTOS_LEGEND } from './photos/PhotosLayer';
import { TRAIL_HEAT_GROUP, TRAIL_HEAT_LEGEND } from './trail-heat/TrailHeatLayer';

const SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
const COLORS = MARKING_COLORS.filter((color) => color !== 'unknown');
/** The shapes are shown in one colour and the colours on one shape: two rows instead of one row per combination. */
const SHAPE_COLOR = 'red';
const COLOR_SHAPE = 'dot';
const UNKNOWN_MARKING: Marking = { shape: 'unknown', color: 'unknown' };

/** The trail lines as the map draws them (`trailLayers` in `@montaro/map-style`). */
const LINES = [
  { key: 'trailSolid', color: '#D7263D', dash: undefined },
  { key: 'trailOther', color: '#6B7A70', dash: '4 4' },
  { key: 'trailAlternative', color: '#1E5BB8', dash: '6 4' },
] as const;

function svgUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * A hut as the map draws it (`HutStatusLayer`): the icon with the status circle at its top right
 * (radius 5, offset 10 px right and 10 px up, white outline).
 */
function hutStatusSvg(iconSvg: string, color: string): string {
  const inner = iconSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="40" viewBox="0 0 44 40">' +
    `<g transform="translate(4 12)">${inner}</g>` +
    `<circle cx="28" cy="16" r="5" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"/></svg>`
  );
}

/** One entry of `getLegendEntries`; the text comes from `labelKey` = `<namespace>.<key>`. */
function EntryRow({ entry }: { entry: LegendEntry }) {
  const dot = entry.labelKey.indexOf('.');
  const namespace = dot > 0 ? entry.labelKey.slice(0, dot) : 'map-layers';
  const key = dot > 0 ? entry.labelKey.slice(dot + 1) : entry.labelKey;
  const t = useTranslations(namespace);
  const icon = entry.icon ? POI_ICON_SVG[entry.icon.replace(/^poi-/, '')] : undefined;
  return (
    <li className="flex min-h-8 items-center gap-2 text-sm text-text">
      {icon ? (
        <img src={svgUrl(icon)} alt="" width={24} height={24} className="shrink-0" />
      ) : (
        <span
          aria-hidden="true"
          className="inline-block size-4 shrink-0 rounded-sm border border-border-strong"
          style={entry.color ? { backgroundColor: entry.color } : undefined}
        />
      )}
      <span>{t(key)}</span>
    </li>
  );
}

/** Every marking, every POI icon, the parallel-lines note and the entries of the active groups. */
export function Legend({
  activeGroups,
  poiCategories,
}: {
  activeGroups: readonly string[];
  /** Categories of points of interest that are switched on; only these are listed (#716). */
  poiCategories: readonly string[];
}) {
  const t = useTranslations('map-layers');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const entries: LegendEntry[] = [
    ...getLegendEntries(activeGroups),
    ...(activeGroups.includes(AVALANCHE_GROUP) ? AVALANCHE_LEGEND : []),
    ...(activeGroups.includes(TRAIL_HEAT_GROUP) ? TRAIL_HEAT_LEGEND : []),
    ...(activeGroups.includes(PHOTOS_GROUP) ? PHOTOS_LEGEND : []),
    // The shade is drawn by `SunShadowLayer`, not by the style (#713).
    ...(activeGroups.includes(SHADOW_GROUP)
      ? [{ color: '#18264A', labelKey: 'map-terrain.shadow.legend' }]
      : []),
  ];

  // Only the categories that are on, and none while the whole points layer is off.
  const shownPois = activeGroups.includes('pois')
    ? Object.entries(POI_ICON_SVG).filter(([category]) => poiCategories.includes(category))
    : [];

  // The status badge of the huts, drawn by `HutStatusLayer` (#715): shown with the hut icon of the map (#974).
  const hutCategory = activeGroups.includes('pois')
    ? HUT_CATEGORIES.find((c) => poiCategories.includes(c))
    : undefined;
  const hutIcon = hutCategory ? POI_ICON_SVG[hutCategory] : undefined;

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="legend-markings">
        <h3 id="legend-markings" className="mb-2 text-sm font-semibold text-text">
          {t('legend.markings')}
        </h3>
        <p className="mb-1 text-xs text-text-muted">{t('legend.markingShapes')}</p>
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
          {SHAPES.map((shape) => (
            <li key={shape}>
              <MarkingBadge
                size="sm"
                marking={{ shape, color: SHAPE_COLOR }}
                label={t(`legend.shape.${shape}`)}
              />
            </li>
          ))}
        </ul>
        <p className="mb-1 text-xs text-text-muted">{t('legend.markingColors')}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {COLORS.map((color) => (
            <li key={color}>
              <MarkingBadge
                size="sm"
                marking={{ shape: COLOR_SHAPE, color }}
                label={t(`legend.color.${color}`)}
              />
            </li>
          ))}
          <li>
            <MarkingBadge
              size="sm"
              marking={UNKNOWN_MARKING}
              label={markingLabel(UNKNOWN_MARKING, locale)}
            />
          </li>
        </ul>
      </section>

      <section aria-labelledby="legend-trails">
        <h3 id="legend-trails" className="mb-2 text-sm font-semibold text-text">
          {t('legend.trails')}
        </h3>
        <ul className="flex flex-col gap-1">
          {LINES.map((line) => (
            <li key={line.key} className="flex min-h-8 items-center gap-3 text-sm text-text">
              <svg
                width="40"
                height="12"
                viewBox="0 0 40 12"
                aria-hidden="true"
                className="shrink-0"
              >
                <path d="M2 6 H38" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
                <path
                  d="M2 6 H38"
                  stroke={line.color}
                  strokeWidth="3"
                  strokeLinecap={line.dash ? 'butt' : 'round'}
                  strokeDasharray={line.dash}
                />
              </svg>
              <span>{t(`legend.${line.key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="legend-starts">
        <h3 id="legend-starts" className="mb-2 text-sm font-semibold text-text">
          {t('legend.starts')}
        </h3>
        <ul className="flex flex-col gap-1">
          <li className="flex min-h-8 items-center gap-3 text-sm text-text">
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
              <circle cx="14" cy="14" r="12" fill="#26332B" stroke="#FFFFFF" strokeWidth="2" />
              <text x="14" y="18" textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFFFFF">
                12
              </text>
            </svg>
            <span>{t('legend.startsGroup')}</span>
          </li>
          <li className="flex min-h-8 items-center gap-3 text-sm text-text">
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
              <circle cx="14" cy="14" r="6" fill="#1E5BB8" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
            <span>{t('legend.startPoint')}</span>
          </li>
        </ul>
      </section>

      {shownPois.length > 0 ? (
        <section aria-labelledby="legend-poi">
          <h3 id="legend-poi" className="mb-2 text-sm font-semibold text-text">
            {t('legend.poi')}
          </h3>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {shownPois.map(([category, svg]) => (
              <li key={category} className="flex min-h-8 items-center gap-2 text-sm text-text">
                <img src={svgUrl(svg)} alt="" width={24} height={24} className="shrink-0" />
                <span>{t(`poi.${category}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hutIcon ? (
        <section aria-labelledby="legend-huts">
          <h3 id="legend-huts" className="mb-2 text-sm font-semibold text-text">
            {t('legend.huts')}
          </h3>
          <ul className="flex flex-col gap-1">
            {(['open', 'closed', 'unknown'] as const).map((status) => (
              <li key={status} className="flex min-h-8 items-center gap-2 text-sm text-text">
                <img
                  src={svgUrl(hutStatusSvg(hutIcon, HUT_STATUS_COLORS[status]))}
                  alt=""
                  width={33}
                  height={30}
                  className="shrink-0"
                />
                <span>{t(`huts.legend.${status}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="legend-parallel">
        <h3 id="legend-parallel" className="mb-2 text-sm font-semibold text-text">
          {t('legend.parallel')}
        </h3>
        <div className="flex items-center gap-3 text-sm text-text">
          <svg width="40" height="24" viewBox="0 0 40 24" aria-hidden="true" className="shrink-0">
            <path d="M2 18 L38 6" stroke="#D7263D" strokeWidth="3" strokeLinecap="round" />
            <path d="M2 23 L38 11" stroke="#1E5BB8" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <p>{t('legend.parallelText')}</p>
        </div>
      </section>

      {entries.length > 0 ? (
        <section aria-labelledby="legend-layers">
          <h3 id="legend-layers" className="mb-2 text-sm font-semibold text-text">
            {t('legend.layers')}
          </h3>
          <ul className="flex flex-col gap-1">
            {entries.map((entry) => (
              <EntryRow key={entry.labelKey} entry={entry} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

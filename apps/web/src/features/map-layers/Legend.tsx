'use client';

import { getLegendEntries, type LegendEntry } from '@montaro/map-style';
import { MARKING_COLORS, type Marking, markingLabel } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';

import { POI_ICON_SVG } from './poiIcons';

const SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
const COLORS = MARKING_COLORS.filter((color) => color !== 'unknown');

const MARKINGS: Array<Marking | null> = [
  ...SHAPES.flatMap((shape) => COLORS.map((color): Marking => ({ shape, color }))),
  { shape: 'unknown', color: 'unknown' },
];

function svgUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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
export function Legend({ activeGroups }: { activeGroups: readonly string[] }) {
  const t = useTranslations('map-layers');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const entries = getLegendEntries(activeGroups);

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="legend-markings">
        <h3 id="legend-markings" className="mb-2 text-sm font-semibold text-text">
          {t('legend.markings')}
        </h3>
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {MARKINGS.map((marking) => {
            const label = markingLabel(marking, locale);
            return (
              <li key={label}>
                <MarkingBadge size="sm" marking={marking} label={label} />
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="legend-poi">
        <h3 id="legend-poi" className="mb-2 text-sm font-semibold text-text">
          {t('legend.poi')}
        </h3>
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {Object.entries(POI_ICON_SVG).map(([category, svg]) => (
            <li key={category} className="flex min-h-8 items-center gap-2 text-sm text-text">
              <img src={svgUrl(svg)} alt="" width={24} height={24} className="shrink-0" />
              <span>{t(`poi.${category}`)}</span>
            </li>
          ))}
        </ul>
      </section>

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

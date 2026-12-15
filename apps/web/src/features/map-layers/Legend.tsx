'use client';

import { getLegendEntries, type LegendEntry } from '@montaro/map-style';
import { MARKING_COLORS, type Marking, markingLabel } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

import { AVALANCHE_GROUP, AVALANCHE_LEGEND } from './avalanche/AvalancheLayer';
import { SHADOW_GROUP } from '@/features/map-terrain';
import { HUT_CATEGORIES, HUT_STATUS_COLORS } from './huts/HutStatusLayer';
import { POI_CATEGORY_GROUPS } from './groups';
import { useSession } from '@/lib/session';
import type { SymbolFilter } from './useLayerChoices';
import { LAYER_ICON_SVG, POI_ICON_SVG } from './poiIcons';
import type { HazardType } from '@/features/hazards/api';
import { HAZARD_ICON_SVG } from '@/features/hazards/hazardIcons';
import { PHOTOS_GROUP, PHOTOS_LEGEND } from './photos/PhotosLayer';
import { TRAIL_HEAT_GROUP, TRAIL_HEAT_LEGEND } from './trail-heat/TrailHeatLayer';

const SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
const COLORS = MARKING_COLORS.filter((color) => color !== 'unknown');
/** The shapes are shown in one colour and the colours on one shape: two rows instead of one row per combination. */
const SHAPE_COLOR = 'red';
const COLOR_SHAPE = 'dot';
const UNKNOWN_MARKING: Marking = { shape: 'unknown', color: 'unknown' };

/**
 * The trail lines as the map draws them (`trailLayers` in `@montaro/map-style`): one colour for
 * every trail (`trailLine` of the light theme, #1084); the marking colours are on the symbols only.
 */
const TRAIL_LINE = '#7B2D8E';
const LINES = [
  { key: 'trailSolid', color: TRAIL_LINE, dash: undefined },
  { key: 'trailOther', color: TRAIL_LINE, dash: '4 4' },
  { key: 'trailAlternative', color: TRAIL_LINE, dash: '6 4' },
] as const;

/** Texts of the symbol filter (#1089), kept here: the locale files are not part of this change. */
const FILTER_TEXT = {
  ro: {
    hint: 'Bifează ce vrei să vezi pe hartă. Un traseu apare doar dacă forma și culoarea marcajului lui sunt bifate.',
    shapeUnknown: 'Formă necunoscută',
    colorUnknown: 'Culoare necunoscută',
    only: 'Doar acesta',
    onlyLabel: 'Arată doar „{name}”',
    selectAll: 'Selectează tot',
    selectNone: 'Debifează tot',
    poiHint: 'Bifează categoriile de puncte de interes pe care vrei să le vezi pe hartă.',
    activeTitle: 'Filtru activ pe hartă',
    activeText: 'Harta nu arată toate marcajele sau simbolurile.',
    showAll: 'Arată tot',
    legendActive: 'filtru activ',
    edit: 'Editează',
    done: 'Gata',
    editHint: 'Mod de editare: debifează ce nu vrei să vezi pe hartă. Alegerea se salvează pe contul tău; fără ea, se afișează tot.',
    editHintLocal: 'Mod de editare: debifează ce nu vrei să vezi pe hartă. Alegerea se salvează pe acest dispozitiv; fără ea, se afișează tot.',
  },
  en: {
    hint: 'Tick what you want to see on the map. A trail is shown only if both the shape and the colour of its marking are ticked.',
    shapeUnknown: 'Unknown shape',
    colorUnknown: 'Unknown colour',
    only: 'Only this',
    onlyLabel: 'Show only “{name}”',
    selectAll: 'Select all',
    selectNone: 'Untick all',
    poiHint: 'Tick the categories of points of interest you want to see on the map.',
    activeTitle: 'Filter active on the map',
    activeText: 'The map does not show every marking or symbol.',
    showAll: 'Show all',
    legendActive: 'filter active',
    edit: 'Edit',
    done: 'Done',
    editHint: 'Edit mode: untick what you do not want to see on the map. Your choice is saved on your account; without one, everything is shown.',
    editHintLocal: 'Edit mode: untick what you do not want to see on the map. Your choice is saved on this device; without one, everything is shown.',
  },
} as const;

/** The texts of the symbol filter in the language of the page. */
export function useFilterText() {
  return FILTER_TEXT[useLocale() === 'en' ? 'en' : 'ro'];
}

/** A checkbox row of the legend: 44 px tall, with a button for „only this” when `onOnly` is given. */
function CheckRow({
  checked,
  onChange,
  onOnly,
  onlyName,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onOnly?: () => void;
  onlyName?: string;
  children: ReactNode;
}) {
  const text = useFilterText();
  return (
    <li className="flex min-h-11 items-center gap-1">
      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm text-text">
        <span className="relative inline-flex size-5 shrink-0">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => onChange(event.target.checked)}
            className="peer m-0 size-5 cursor-pointer appearance-none rounded-sm border-2 border-black bg-white checked:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <svg
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden size-5 peer-checked:block"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 10.5l3.5 3.5L15 7" />
          </svg>
        </span>
        {children}
      </label>
      {onOnly ? (
        <button
          type="button"
          onClick={onOnly}
          aria-label={text.onlyLabel.replace('{name}', onlyName ?? '')}
          className="min-h-11 min-w-11 shrink-0 rounded-control px-2 text-xs font-medium text-text-muted underline hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
        >
          {text.only}
        </button>
      ) : null}
    </li>
  );
}

/** A real button of the legend (background and border, #1176), at least 44 × 44 px. */
function ActionButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-border bg-surface px-4 text-sm font-semibold text-text shadow-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
    >
      {children}
    </button>
  );
}

/** Shown while any marking or symbol is unchecked, so a filter is never forgotten. */
export function FilterActiveNote({ filter }: { filter: SymbolFilter }) {
  const text = useFilterText();
  if (!filter.active) return null;
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-muted px-3 py-1 text-sm text-text"
    >
      <p>
        <span className="font-semibold">{text.activeTitle}.</span> {text.activeText}
      </p>
      <ActionButton onClick={filter.resetAll}>{text.showAll}</ActionButton>
    </div>
  );
}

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
    `<circle cx="28" cy="16" r="5" fill="${color}"/></svg>`
  );
}


/**
 * What the base map draws without a switch of its own (#1077): small drawings like the ones on the
 * map (`packages/map-style`, light theme). Contour spacing is the one of the `contours` tiles
 * (`INTERVAL_M` = 20 m, `INDEX_INTERVAL_M` = 100 m in the pipeline).
 */
const MAP_ROWS = [
  'aerialwaySolid',
  'aerialwayDashed',
  'rail',
  'roadMajor',
  'roadPrimary',
  'roadSecondary',
  'roadMinor',
  'track',
  'path',
  'scree',
  'scrub',
  'wetland',
  'cliff',
  'ridge',
  'water',
  'forest',
  'building',
  'contour',
  'contourIndex',
  'protectedArea',
  'peak',
  'saddle',
] as const;
type MapRow = (typeof MAP_ROWS)[number];

/** The spacing of the contour lines in the `contours` tiles (pipeline: `INTERVAL_M`, `INDEX_INTERVAL_M`). */
const CONTOUR_INTERVAL_M = 20;
const CONTOUR_INDEX_M = 100;

const W = 40;
const H = 16;
const MID = H / 2;
const LINE = `M2 ${MID} H${W - 2}`;

function MapSwatch({ row }: { row: MapRow }) {
  const line = (stroke: string, width: number, extra: Record<string, string | number> = {}) => (
    <path d={LINE} stroke={stroke} strokeWidth={width} fill="none" {...extra} />
  );
  let body: ReactNode;
  switch (row) {
    case 'aerialwaySolid':
    case 'aerialwayDashed':
      body = (
        <>
          {line('#4A4036', 1.2, row === 'aerialwayDashed' ? { strokeDasharray: '4 2' } : {})}
          {line('#4A4036', 5, { strokeDasharray: '0.4 5' })}
        </>
      );
      break;
    case 'rail':
      body = (
        <>
          {line('#5A5F5C', 3)}
          {line('#FFFFFF', 1.6, { strokeDasharray: '3 3' })}
        </>
      );
      break;
    case 'roadMajor':
      body = line('#E3A867', 4, { strokeLinecap: 'round' });
      break;
    case 'roadPrimary':
      body = line('#EBC98F', 3.4, { strokeLinecap: 'round' });
      break;
    case 'roadSecondary':
      body = line('#F2E1B6', 2.6, { strokeLinecap: 'round' });
      break;
    case 'roadMinor':
      body = (
        <>
          {line('#C9C2B0', 3, { strokeLinecap: 'round' })}
          {line('#FFFFFF', 1.8, { strokeLinecap: 'round' })}
        </>
      );
      break;
    case 'track':
      body = line('#9C8B6E', 1.4, { strokeDasharray: '3 2', opacity: 0.85 });
      break;
    case 'path':
      body = line('#7D7466', 1, { strokeDasharray: '2 2', opacity: 0.8 });
      break;
    case 'scree':
      body = <rect x="2" y="2" width={W - 4} height={H - 4} rx="2" fill="#E2DFD8" stroke="#B9B4A8" />;
      break;
    case 'scrub':
      body = <rect x="2" y="2" width={W - 4} height={H - 4} rx="2" fill="#B5D39C" />;
      break;
    case 'wetland':
      body = (
        <>
          <rect x="2" y="2" width={W - 4} height={H - 4} rx="2" fill="#9CC3DB" opacity="0.5" />
          <rect
            x="2"
            y="2"
            width={W - 4}
            height={H - 4}
            rx="2"
            fill="none"
            stroke="#4F8DB5"
            strokeDasharray="1 2"
          />
        </>
      );
      break;
    case 'cliff':
      body = (
        <>
          {line('#6E6A63', 1)}
          <path
            d={`M2 ${MID + 2} H${W - 2}`}
            stroke="#6E6A63"
            strokeWidth="3"
            strokeDasharray="0.4 3"
          />
        </>
      );
      break;
    case 'ridge':
      body = line('#8A8478', 0.9);
      break;
    case 'water':
      body = <rect x="2" y="2" width={W - 4} height={H - 4} rx="3" fill="#A9CCE3" />;
      break;
    case 'forest':
      body = <rect x="2" y="2" width={W - 4} height={H - 4} rx="2" fill="#8FBF7A" />;
      break;
    case 'building':
      body = <rect x="12" y="3" width="16" height="10" fill="#D8D2C4" stroke="#B9B2A2" />;
      break;
    case 'contour':
      body = line('#9A7448', 0.8, { opacity: 0.6 });
      break;
    case 'contourIndex':
      body = line('#9A7448', 1.6, { opacity: 0.8 });
      break;
    case 'protectedArea':
      body = line('#2E7D4F', 1.5, { strokeDasharray: '4 2' });
      break;
    case 'peak':
      body = <path d={`M${W / 2 - 6} ${H - 3} L${W / 2} 3 L${W / 2 + 6} ${H - 3} Z`} fill="#26332B" />;
      break;
    case 'saddle':
      // Același simbol negru ca pe hartă (sprite-ul `poi-saddle`), #1168.
      body = (
        <image
          href={svgUrl(POI_ICON_SVG.saddle ?? '')}
          x={W / 2 - MID}
          y="0"
          width={H}
          height={H}
        />
      );
      break;
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="shrink-0">
      {body}
    </svg>
  );
}

/**
 * The line layers as the map draws them (`mtb.ts`, `winter.ts`, `vertical.ts` in `@montaro/map-style`):
 * a sample of the line (same pattern and colours) with the symbol that runs along it, keyed by the
 * `icon` of the legend entry.
 */
const LINE_SYMBOLS: Record<string, { lines: string; icon?: string }> = {
  // Double dashed line: purple dashes with a white dash inside.
  'mtb-bicycle': {
    lines:
      '<path d="M2 12 H30" stroke="#5B2C83" stroke-width="5" stroke-dasharray="9 6"/>' +
      '<path d="M2 12 H30" stroke="#FFFFFF" stroke-width="1.8" stroke-dasharray="9 6"/>',
    icon: 'mtb-bicycle',
  },
  // Dotted line.
  'winter-snowshoe': {
    lines:
      '<path d="M3 12 H30" stroke="#0B5C8C" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="0.1 6.5"/>',
    icon: 'winter-snowshoe',
  },
  // Dashed line.
  'winter-ski': {
    lines: '<path d="M2 12 H30" stroke="#0B5C8C" stroke-width="3.5" stroke-dasharray="14 7"/>',
    icon: 'winter-ski',
  },
  // Hatched band over the trail line.
  'via-ferrata': {
    lines:
      '<path d="M2 12 H38" stroke="#9F1239" stroke-width="9" stroke-dasharray="2.5 5"/>' +
      '<path d="M2 12 H38" stroke="#9F1239" stroke-width="2"/>',
  },
};

function lineSymbolSvg(symbol: { lines: string; icon?: string }): string {
  const icon = symbol.icon ? LAYER_ICON_SVG[symbol.icon] : undefined;
  const inner = icon ? icon.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') : '';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24">' +
    `<g fill="none" stroke-linejoin="round">${symbol.lines}</g>` +
    (icon ? `<g transform="translate(32 0)">${inner}</g>` : '') +
    '</svg>'
  );
}

/**
 * One entry of `getLegendEntries`; the text comes from `labelKey` = `<namespace>.<key>`.
 * An entry with a symbol is a layer; an entry with neither symbol nor colour is a note and shows
 * as small text under its layer, with nothing in front of it (#1064).
 */
function EntryRow({ entry }: { entry: LegendEntry }) {
  const dot = entry.labelKey.indexOf('.');
  const namespace = dot > 0 ? entry.labelKey.slice(0, dot) : 'map-layers';
  const key = dot > 0 ? entry.labelKey.slice(dot + 1) : entry.labelKey;
  const t = useTranslations(namespace);
  if (!entry.icon && !entry.color) {
    return <li className="pl-1 text-xs text-text-muted">{t(key)}</li>;
  }
  const iconName = entry.icon ?? '';
  const lineSymbol = LINE_SYMBOLS[iconName];
  const icon = lineSymbol
    ? lineSymbolSvg(lineSymbol)
    : iconName.startsWith('hazard-')
      ? HAZARD_ICON_SVG[iconName.slice('hazard-'.length) as HazardType]
      : (POI_ICON_SVG[iconName.replace(/^poi-/, '')] ?? LAYER_ICON_SVG[iconName]);
  const wide = Boolean(lineSymbol);
  return (
    <li className="flex min-h-8 items-center gap-2 text-sm text-text">
      {icon ? (
        <img
          src={svgUrl(icon)}
          alt=""
          width={wide ? (lineSymbol?.icon ? 56 : 40) : 24}
          height={24}
          className="shrink-0"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-block h-3 w-6 shrink-0 rounded-sm"
          style={{ backgroundColor: entry.color }}
        />
      )}
      <span>{t(key)}</span>
    </li>
  );
}

/** Categories of #1078 belong to style groups without a switch (#1169): listed once the style has the group. */
function hasOwnSwitchOn(category: string, activeGroups: readonly string[]): boolean {
  const group = POI_CATEGORY_GROUPS.find(
    (item) => item.id.startsWith('poi_') && item.categories.includes(category),
  );
  return group === undefined || activeGroups.includes(group.id);
}

/** Every marking, every POI icon, the parallel-lines note and the entries of the active groups. */
export function Legend({
  activeGroups,
  poiCategories,
  symbolFilter,
}: {
  activeGroups: readonly string[];
  /** Categories of points of interest that are switched on; only these are listed (#716). */
  poiCategories: readonly string[];
  /** The checkboxes (#1089); without it the legend only lists, as before. */
  symbolFilter?: SymbolFilter;
}) {
  const t = useTranslations('map-layers');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const text = useFilterText();
  // Normal mode lists what the map shows; „Editează” turns on the checkboxes (#1171).
  const [editing, setEditing] = useState(false);
  const edit = symbolFilter !== undefined && editing;
  const hiddenShapes = symbolFilter?.hiddenShapes ?? [];
  const hiddenColors = symbolFilter?.hiddenColors ?? [];
  const { status } = useSession();
  const loggedIn = status === 'authenticated';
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
  // With the checkboxes, the unchecked categories stay in the list so they can be checked again.
  // Vârful și șaua apar doar la „Hartă” (#1168), nu și aici.
  const shownPois = activeGroups.includes('pois')
    ? Object.entries(POI_ICON_SVG).filter(
        ([category]) =>
          category !== 'peak' &&
          category !== 'saddle' &&
          (edit || poiCategories.includes(category)) &&
          hasOwnSwitchOn(category, activeGroups),
      )
    : [];

  // The status badge of the huts, drawn by `HutStatusLayer` (#715): shown with the hut icon of the map (#974).
  const hutCategory = activeGroups.includes('pois')
    ? HUT_CATEGORIES.find((c) => poiCategories.includes(c))
    : undefined;
  const hutIcon = hutCategory ? POI_ICON_SVG[hutCategory] : undefined;

  return (
    <div className="flex flex-col gap-5">
      {symbolFilter ? (
        <div className="flex flex-col gap-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setEditing((value) => !value)}
              aria-pressed={editing}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border px-4 text-sm font-semibold shadow-sm focus-visible:outline-2 focus-visible:outline-focus ${
                editing
                  ? 'border-black bg-black text-white hover:bg-neutral-800'
                  : 'border-border bg-surface text-text hover:bg-surface-muted'
              }`}
            >
              {editing ? text.done : text.edit}
            </button>
          </div>
          {editing ? (
            <p className="text-xs text-text-muted">
              {loggedIn ? text.editHint : text.editHintLocal}
            </p>
          ) : null}
          <FilterActiveNote filter={symbolFilter} />
        </div>
      ) : null}

      <section aria-labelledby="legend-markings">
        <h3 id="legend-markings" className="mb-2 text-sm font-semibold text-text">
          {t('legend.markings')}
        </h3>
        {edit && symbolFilter ? (
          <>
            <p className="mb-1 text-xs text-text-muted">{text.hint}</p>
            <div className="mb-1">
              <ActionButton onClick={symbolFilter.resetMarkings}>{text.selectAll}</ActionButton>
            </div>
            <p className="mb-1 text-xs text-text-muted">{t('legend.markingShapes')}</p>
            <ul className="mb-2 flex flex-col">
              {SHAPES.map((shape) => (
                <CheckRow
                  key={shape}
                  checked={!symbolFilter.hiddenShapes.includes(shape)}
                  onChange={(checked) => symbolFilter.setMarkingShown('shape', shape, checked)}
                  onOnly={() => symbolFilter.onlyMarking('shape', shape)}
                  onlyName={t(`legend.shape.${shape}`)}
                >
                  <MarkingBadge
                    size="sm"
                    marking={{ shape, color: SHAPE_COLOR }}
                    label={t(`legend.shape.${shape}`)}
                  />
                </CheckRow>
              ))}
              <CheckRow
                checked={!symbolFilter.hiddenShapes.includes('unknown')}
                onChange={(checked) => symbolFilter.setMarkingShown('shape', 'unknown', checked)}
                onOnly={() => symbolFilter.onlyMarking('shape', 'unknown')}
                onlyName={text.shapeUnknown}
              >
                <MarkingBadge size="sm" marking={UNKNOWN_MARKING} label={text.shapeUnknown} />
              </CheckRow>
            </ul>
            <p className="mb-1 text-xs text-text-muted">{t('legend.markingColors')}</p>
            <ul className="flex flex-col">
              {COLORS.map((color) => (
                <CheckRow
                  key={color}
                  checked={!symbolFilter.hiddenColors.includes(color)}
                  onChange={(checked) => symbolFilter.setMarkingShown('color', color, checked)}
                  onOnly={() => symbolFilter.onlyMarking('color', color)}
                  onlyName={t(`legend.color.${color}`)}
                >
                  <MarkingBadge
                    size="sm"
                    marking={{ shape: COLOR_SHAPE, color }}
                    label={t(`legend.color.${color}`)}
                  />
                </CheckRow>
              ))}
              <CheckRow
                checked={!symbolFilter.hiddenColors.includes('unknown')}
                onChange={(checked) => symbolFilter.setMarkingShown('color', 'unknown', checked)}
                onOnly={() => symbolFilter.onlyMarking('color', 'unknown')}
                onlyName={text.colorUnknown}
              >
                <MarkingBadge size="sm" marking={UNKNOWN_MARKING} label={text.colorUnknown} />
              </CheckRow>
            </ul>
          </>
        ) : (
          <>
            <p className="mb-1 text-xs text-text-muted">{t('legend.markingShapes')}</p>
            <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
              {SHAPES.filter((shape) => !hiddenShapes.includes(shape)).map((shape) => (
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
              {COLORS.filter((color) => !hiddenColors.includes(color)).map((color) => (
                <li key={color}>
                  <MarkingBadge
                    size="sm"
                    marking={{ shape: COLOR_SHAPE, color }}
                    label={t(`legend.color.${color}`)}
                  />
                </li>
              ))}
              {hiddenShapes.includes('unknown') || hiddenColors.includes('unknown') ? null : (
                <li>
                  <MarkingBadge
                    size="sm"
                    marking={UNKNOWN_MARKING}
                    label={markingLabel(UNKNOWN_MARKING, locale)}
                  />
                </li>
              )}
            </ul>
          </>
        )}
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

      <section aria-labelledby="legend-map">
        <h3 id="legend-map" className="mb-2 text-sm font-semibold text-text">
          {t('legend.map.title')}
        </h3>
        <ul className="flex flex-col gap-1">
          {MAP_ROWS.map((row) => (
            <li key={row} className="flex min-h-8 items-center gap-3 text-sm text-text">
              <MapSwatch row={row} />
              <span>
                {row === 'contour' || row === 'contourIndex'
                  ? t(`legend.map.${row}`, { interval: CONTOUR_INTERVAL_M, index: CONTOUR_INDEX_M })
                  : t(`legend.map.${row}`)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {shownPois.length > 0 ? (
        <section aria-labelledby="legend-poi">
          <h3 id="legend-poi" className="mb-2 text-sm font-semibold text-text">
            {t('legend.poi')}
          </h3>
          {edit && symbolFilter ? (
            <>
              <p className="mb-1 text-xs text-text-muted">{text.poiHint}</p>
              <div className="mb-1 flex flex-wrap gap-x-2">
                <ActionButton onClick={() => symbolFilter.setAllPoiShown(true)}>
                  {text.selectAll}
                </ActionButton>
                <ActionButton onClick={() => symbolFilter.setAllPoiShown(false)}>
                  {text.selectNone}
                </ActionButton>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-3">
                {shownPois.map(([category, svg]) => (
                  <CheckRow
                    key={category}
                    checked={poiCategories.includes(category)}
                    onChange={(checked) => symbolFilter.setPoiShown(category, checked)}
                  >
                    <img src={svgUrl(svg)} alt="" width={24} height={24} className="shrink-0" />
                    <span>{t(`poi.${category}`)}</span>
                  </CheckRow>
                ))}
              </ul>
            </>
          ) : (
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {shownPois.map(([category, svg]) => (
                <li key={category} className="flex min-h-8 items-center gap-2 text-sm text-text">
                  <img src={svgUrl(svg)} alt="" width={24} height={24} className="shrink-0" />
                  <span>{t(`poi.${category}`)}</span>
                </li>
              ))}
            </ul>
          )}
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

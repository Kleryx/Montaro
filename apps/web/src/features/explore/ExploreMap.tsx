'use client';

import type { Map as MapLibreMap, MapGeoJSONFeature, MapLayerMouseEvent } from 'maplibre-gl';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';
import { Link } from '@/i18n/navigation';
import { Button } from '@montaro/ui';
import { fetchTrail, trailKey } from '@/features/trail-page/api';

import { MARKING_COLORS, trailColor, trailWidth } from '@montaro/map-style';

import {
  useMap,
  useMapConfig,
  useMapLayer,
  withDataVersion,
} from '../map';
import { photoFeatureNear } from '@/features/map-layers/photos/PhotosLayer';
import { TRAIL_ALERTS_ANCHOR, TrailAlertWarning } from '@/features/trail-page/TrailAlertWarning';

import { usePoiHover } from './usePoiHover';
import { usePoiLongPress } from './usePoiLongPress';
import { ReportIncident } from './ReportIncident';
import { type Bbox, clampBbox, parseBbox, type TrailSummary } from './api';
import { MapTrailCard } from './MapTrailCard';

export const HIGHLIGHT_SOURCE = 'explore-highlight';
export const HIGHLIGHT_LINE = 'explore-highlight-line';
export const HIGHLIGHT_CASING = 'explore-highlight-casing';
/** The lines of the base style: a click on one opens the short summary. */
export const TRAIL_LINE_LAYERS = [
  'trails-line-solid',
  'trails-line-other',
  'trails-line-alternative',
];

/** How far from a trail line (in pixels) a click or a hover still picks it; more on touch screens. */
const PICK_RADIUS_MOUSE = 10;
const PICK_RADIUS_TOUCH = 18;

function pickRadius(): number {
  const coarse =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  return coarse ? PICK_RADIUS_TOUCH : PICK_RADIUS_MOUSE;
}

/** Squared pixel distance from point `p` to the segment `a`-`b`. */
function segmentDistance2(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const x = a.x + t * dx - p.x;
  const y = a.y + t * dy - p.y;
  return x * x + y * y;
}

function lineDistance2(map: MapLibreMap, point: { x: number; y: number }, geometry: unknown): number {
  const geo = geometry as { type?: string; coordinates?: unknown } | undefined;
  let lines: number[][][] = [];
  if (geo?.type === 'LineString') lines = [geo.coordinates as number[][]];
  else if (geo?.type === 'MultiLineString') lines = geo.coordinates as number[][][];
  let best = Infinity;
  for (const line of lines) {
    let prev: { x: number; y: number } | null = null;
    for (const c of line) {
      const projected = map.project([c[0] ?? 0, c[1] ?? 0]);
      if (prev) best = Math.min(best, segmentDistance2(point, prev, projected));
      prev = projected;
    }
  }
  return best;
}

/**
 * The trail line closest to `point`, within a few pixels of it (not only exactly under it), so a
 * trail is easy to hit with a finger or a mouse (#936).
 */
function nearestTrailFeature(
  map: MapLibreMap,
  point: { x: number; y: number },
): MapGeoJSONFeature | undefined {
  const layers = TRAIL_LINE_LAYERS.filter((id) => map.getLayer(id));
  if (layers.length === 0) return undefined;
  const radius = pickRadius();
  const found = map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers },
  );
  let best: MapGeoJSONFeature | undefined;
  let bestDistance = radius * radius;
  for (const feature of found) {
    const distance = lineDistance2(map, point, feature.geometry);
    if (distance <= bestDistance) {
      best = feature;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Every trail drawn on the nearest line to `point` (#1085): on a common stretch the trails share
 * one line, so all of them are equally near. One feature per trail, in the order of the map.
 */
function trailsOnNearestLine(
  map: MapLibreMap,
  point: { x: number; y: number },
): MapGeoJSONFeature[] {
  const layers = TRAIL_LINE_LAYERS.filter((id) => map.getLayer(id));
  if (layers.length === 0) return [];
  const radius = pickRadius();
  const found = map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers },
  );
  const scored = found
    .map((feature) => ({ feature, distance: lineDistance2(map, point, feature.geometry) }))
    .filter((item) => item.distance <= radius * radius);
  if (scored.length === 0) return [];
  const best = Math.min(...scored.map((item) => item.distance));
  const seen = new Set<string>();
  const result: MapGeoJSONFeature[] = [];
  // Within half a pixel of the nearest: the same shared line, not a neighbouring path.
  for (const { feature, distance } of scored) {
    if (distance > best + 0.25) continue;
    const id = String(feature.properties?.trail_id ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(feature);
  }
  return result;
}

/** The trail whose marking symbol is under `point`: on a common stretch it names one trail exactly. */
function markingFeatureAt(map: MapLibreMap, point: { x: number; y: number }) {
  if (!map.getLayer(MARKING_LAYER)) return undefined;
  return map.queryRenderedFeatures([point.x, point.y], { layers: [MARKING_LAYER] })[0];
}

const MARKING_LAYER = 'trails-marking-symbols';

const NOTHING: ['==', ['get', 'trail_id'], string] = ['==', ['get', 'trail_id'], ''];

/**
 * The highlight of the focused card, the hovered trail and the selected one: the whole trail line,
 * found by `trail_id` in the vector tiles. It is its own component, rendered only once the tiles
 * URL is known: a page opened straight on an area (`area_id`) gets the map config after the style
 * is ready, and the layers must not be registered before that (#1185).
 */
function TrailHighlight({ trailsUrl, ids }: { trailsUrl: string; ids: readonly string[] }) {
  const { map, styleVersion } = useMap();

  useMapLayer({
    id: HIGHLIGHT_SOURCE,
    group: 'trails',
    // Under the marking symbols and the points of interest, so the icons stay on top.
    beforeId: 'trails-marking-symbols',
    source: { type: 'vector', url: trailsUrl },
    layers: [
      {
        id: HIGHLIGHT_CASING,
        type: 'line',
        'source-layer': 'trail_lines',
        filter: NOTHING,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': trailWidth(6) as never },
      },
      {
        id: HIGHLIGHT_LINE,
        type: 'line',
        'source-layer': 'trail_lines',
        filter: NOTHING,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        // The trail's own marking colour, opaque and clearly wider than the see-through trails
        // under it (#637, #1185).
        paint: {
          'line-color': trailColor() as never,
          'line-opacity': 1,
          'line-width': trailWidth(3) as never,
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const filter = ids.length > 0 ? ['in', ['get', 'trail_id'], ['literal', [...ids]]] : NOTHING;
    for (const layer of [HIGHLIGHT_CASING, HIGHLIGHT_LINE]) {
      if (map.getLayer(layer)) map.setFilter(layer, filter as never);
    }
  }, [map, styleVersion, ids]);

  return null;
}

/** How long the pointer rests on a shared line before the picker opens. */
const PICKER_DWELL_MS = 1200;

interface PickerItem {
  id: string | null;
  slug: string | null;
  name: string | null;
  color: string;
}
interface TrailPicker {
  x: number;
  y: number;
  items: PickerItem[];
  /** Opened by a click or tap: focus moves to the list, for the keyboard. */
  focus: boolean;
}

function pickerItems(features: MapGeoJSONFeature[]): PickerItem[] {
  return features.map((feature) => {
    const props = feature.properties as {
      trail_id?: string;
      slug?: string;
      name?: string;
      marking_color?: string;
    };
    const name = typeof props.name === 'string' && props.name.trim() ? props.name.trim() : null;
    const color =
      props.marking_color === 'red' || props.marking_color === 'blue' || props.marking_color === 'yellow'
        ? MARKING_COLORS[props.marking_color]
        : MARKING_COLORS.other;
    return { id: props.trail_id ?? null, slug: props.slug ?? null, name, color };
  });
}

const PICKER_WIDTH = 256;

/** The floating list of the trails that share the line under the pointer (#1186). */
function TrailPickerList({
  map,
  picker,
  selectedId,
  onHover,
  onChoose,
  onClose,
}: {
  map: MapLibreMap | null;
  picker: TrailPicker;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onChoose: (item: PickerItem) => void;
  onClose: () => void;
}) {
  const t = useTranslations('explore');
  const tone = useGlassTone();
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (picker.focus) listRef.current?.querySelector('button')?.focus();
  }, [picker]);
  const container = map?.getContainer();
  const width = container?.clientWidth ?? 0;
  const height = container?.clientHeight ?? 0;
  const left = Math.max(8, Math.min(picker.x + 12, width - PICKER_WIDTH - 8));
  const estimatedHeight = 56 + picker.items.length * 44;
  const top = Math.max(8, Math.min(picker.y + 12, height - estimatedHeight - 8));
  return (
    <section
      aria-label={t('picker.label')}
      style={{ left, top, width: PICKER_WIDTH }}
      className={`${glassToneClass(tone)} absolute z-20 flex max-h-[60%] flex-col gap-1 overflow-y-auto rounded-md p-2 shadow-raised`}
      onMouseLeave={() => onHover(null)}
    >
      <div className="flex items-center gap-2 px-1">
        <h2 className="flex-1 text-xs font-semibold text-text-muted">
          {t('picker.title', { count: picker.items.length })}
        </h2>
        <button
          type="button"
          aria-label={t('picker.close')}
          onClick={onClose}
          className="mt-press inline-flex size-7 shrink-0 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <ul ref={listRef} className="flex flex-col gap-1">
        {picker.items.map((item, index) => (
          <li key={item.id ?? `${item.slug ?? 'trail'}-${index}`}>
            <button
              type="button"
              aria-current={item.id !== null && item.id === selectedId ? 'true' : undefined}
              onMouseEnter={() => onHover(item.id)}
              onFocus={() => onHover(item.id)}
              onBlur={() => onHover(null)}
              onClick={() => onChoose(item)}
              className="mt-press flex min-h-10 w-full items-center gap-2 rounded-control px-2 text-left text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current=true]:bg-surface-muted aria-[current=true]:font-semibold"
            >
              <span
                aria-hidden="true"
                className="size-3 shrink-0 rounded-full border border-white"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate">{item.name ?? t('preview.unnamed')}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ExploreMapProps {
  trails: readonly TrailSummary[];
  highlightedId: string | null;
  /** Bbox of the URL, the area to frame, and the callbacks of the page. */
  bbox: string | null;
  frameKey: string | null;
  onSearchArea: (bbox: Bbox, clamped: boolean) => void;
  /** The search bar is open and uses the top of the map: "search this area" waits. */
  hideSearchArea?: boolean;
  /** A panel (list or filters) covers the left of the map from 768 px. */
  leftPanelOpen?: boolean;
  /** Called when the short summary of a trail opens or closes. */
  onPreviewChange?: (open: boolean) => void;
}

/** What goes on the map: start points with clusters, the highlight, "search this area", the summary. */
export function ExploreMap({
  trails,
  highlightedId,
  bbox,
  frameKey,
  onSearchArea,
  hideSearchArea = false,
  leftPanelOpen = false,
  onPreviewChange,
}: ExploreMapProps) {
  const t = useTranslations('explore');
  const tone = useGlassTone();
  const { map, reducedMotion } = useMap();
  const config = useMapConfig();
  const [moved, setMoved] = useState(false);
  const [selected, setSelected] = useState<{
    id: string | null;
    slug: string | null;
    name: string | null;
  } | null>(null);
  // A click on a line shared by several trails: the card at the bottom lists them first.
  const [variants, setVariants] = useState<PickerItem[] | null>(null);

  const trailsUrl = config.data ? withDataVersion(config.data).sources.trails : null;

  // The trail under the pointer, on the map.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  useEffect(() => {
    if (!map) return;
    const canvas = map.getCanvas();
    const onMove = (event: MapLayerMouseEvent) => {
      // Over a photo the photo wins: no trail highlight under it.
      if (photoFeatureNear(map, event.point)) {
        canvas.style.cursor = 'pointer';
        setHoveredId(null);
        return;
      }
      const feature = nearestTrailFeature(map, event.point);
      canvas.style.cursor = feature ? 'pointer' : '';
      const id = feature?.properties?.trail_id as string | undefined;
      setHoveredId((previous) => (previous === (id ?? null) ? previous : (id ?? null)));
    };
    const onLeave = () => {
      canvas.style.cursor = '';
      setHoveredId(null);
    };
    map.on('mousemove', onMove);
    map.on('mouseout', onLeave);
    return () => {
      map.off('mousemove', onMove);
      map.off('mouseout', onLeave);
      canvas.style.cursor = '';
    };
  }, [map]);
  usePoiHover();
  usePoiLongPress();

  // The trails that share the line under the pointer (#1186): the picker opens after a long hover
  // (mouse only) or on a click, and lists them so the one wanted can be chosen.
  const [picker, setPicker] = useState<TrailPicker | null>(null);
  const [pickerHoverId, setPickerHoverId] = useState<string | null>(null);

  const selectedId = selected?.id ?? null;
  const highlightIds = useMemo(
    () =>
      [...new Set([highlightedId, hoveredId, pickerHoverId, selectedId])].filter(
        (id): id is string => Boolean(id),
      ),
    [highlightedId, hoveredId, pickerHoverId, selectedId],
  );

  // Hover only on a mouse: on a touch screen the tap opens the picker. The pointer must rest on
  // the line for a moment, so moving fast over the map shows nothing.
  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    const onMove = (event: MapLayerMouseEvent) => {
      cancel();
      if (window.matchMedia?.('(pointer: coarse)').matches) return;
      if (photoFeatureNear(map, event.point)) return;
      const { point } = event;
      timer = setTimeout(() => {
        timer = undefined;
        if (map.isMoving()) return;
        const found = trailsOnNearestLine(map, point);
        if (found.length < 2) return;
        setPicker({ x: point.x, y: point.y, items: pickerItems(found), focus: false });
      }, PICKER_DWELL_MS);
    };
    const close = () => {
      cancel();
      setPicker(null);
      setPickerHoverId(null);
    };
    map.on('mousemove', onMove);
    map.on('mouseout', cancel);
    map.on('movestart', close);
    return () => {
      cancel();
      map.off('mousemove', onMove);
      map.off('mouseout', cancel);
      map.off('movestart', close);
    };
  }, [map]);

  useEffect(() => {
    if (!picker) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPicker(null);
      setPickerHoverId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picker]);

  // "Search this area" appears after the user moves the map (drag, keys, zoom buttons), not after
  // the camera moves made here (`ownMove`).
  const ownMove = useRef(false);
  useEffect(() => {
    if (!map) return;
    const onMoveEnd = (event: { originalEvent?: unknown }) => {
      if (ownMove.current && !event.originalEvent) {
        ownMove.current = false;
        return;
      }
      ownMove.current = false;
      setMoved(true);
    };
    map.on('moveend', onMoveEnd);
    return () => {
      map.off('moveend', onMoveEnd);
    };
  }, [map]);

  // The map frames the area of the URL (`bbox`, or the trails of `area_id`) once.
  const framed = useRef<string | null>(null);
  const framing = bbox ?? frameKey;
  useEffect(() => {
    if (!framing) {
      // Clearing the area lets the same area be framed again when it is picked once more.
      framed.current = null;
      return;
    }
    if (!map || framed.current === framing) return;
    const box = parseBbox(bbox);
    const fromTrails = trails.flatMap((trail) => (trail.bbox?.length === 4 ? [trail.bbox] : []));
    let target: Bbox | null = box;
    if (!target && fromTrails.length > 0) {
      target = [
        Math.min(...fromTrails.map((b) => b[0] ?? 0)),
        Math.min(...fromTrails.map((b) => b[1] ?? 0)),
        Math.max(...fromTrails.map((b) => b[2] ?? 0)),
        Math.max(...fromTrails.map((b) => b[3] ?? 0)),
      ];
    }
    if (!target) return;
    framed.current = framing;
    ownMove.current = true;
    const [west, south, east, north] = target;
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 48, animate: !reducedMotion },
    );
  }, [map, bbox, framing, trails, reducedMotion]);

  useEffect(() => {
    if (!map) return;
    const onClick = (event: MapLayerMouseEvent) => {
      // A click on a photo opens the photo only, not the trail under it as well.
      if (photoFeatureNear(map, event.point)) return;
      // A marking symbol names its own trail; on a common stretch the symbols stand in a row.
      const marking = markingFeatureAt(map, event.point);
      setPicker(null);
      setPickerHoverId(null);
      if (marking) {
        setVariants(null);
        selectFeature(marking);
        return;
      }
      const trails = trailsOnNearestLine(map, event.point);
      if (trails.length === 0) return;
      // One trail: its card opens. Several on the same line: the card lists them, to pick one.
      if (trails.length === 1) {
        setVariants(null);
        selectFeature(trails[0]);
        return;
      }
      setSelected(null);
      setVariants(pickerItems(trails));
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  function selectFeature(feature: MapGeoJSONFeature | undefined) {
    if (!feature) return;
    const props = feature.properties as { trail_id?: string; slug?: string; name?: string };
    // The tile feature carries the trail's name, for trails outside the loaded list (#932).
    const name = typeof props.name === 'string' && props.name.trim() ? props.name.trim() : null;
    setSelected({ id: props.trail_id ?? null, slug: props.slug ?? null, name });
  }

  function choosePickerItem(item: PickerItem) {
    setSelected({ id: item.id, slug: item.slug, name: item.name });
    setPicker(null);
    setPickerHoverId(null);
  }

  function closeCard() {
    setSelected(null);
    setVariants(null);
    setPickerHoverId(null);
  }

  // The card closes on a click on the map outside any trail (a drag or zoom does not fire `click`)
  // and on Escape. A click on a trail is handled by the handlers above.
  const cardOpen = selected !== null || variants !== null;
  useEffect(() => {
    if (!map || !cardOpen) return;
    const onMapClick = (event: { point: { x: number; y: number } }) => {
      const layers = [...TRAIL_LINE_LAYERS].filter((id) =>
        map.getLayer(id),
      );
      const hit =
        (layers.length > 0 &&
          map.queryRenderedFeatures([event.point.x, event.point.y], { layers }).length > 0) ||
        markingFeatureAt(map, event.point) !== undefined;
      if (!hit) closeCard();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCard();
    };
    map.on('click', onMapClick);
    window.addEventListener('keydown', onKey);
    return () => {
      map.off('click', onMapClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [map, cardOpen]);

  const previewOpen = Boolean(selected) || variants !== null;
  useEffect(() => {
    onPreviewChange?.(previewOpen);
  }, [previewOpen, onPreviewChange]);

  const preview = selected
    ? (trails.find((trail) => trail.id === selected.id || trail.slug === selected.slug) ?? null)
    : null;

  const searchArea = () => {
    if (!map) return;
    const [[west = 0, south = 0], [east = 0, north = 0]] = map.getBounds().toArray();
    const { bbox: box, clamped } = clampBbox([west, south, east, north]);
    setMoved(false);
    onSearchArea(box, clamped);
  };

  return (
    <>
      {trailsUrl ? <TrailHighlight trailsUrl={trailsUrl} ids={highlightIds} /> : null}
      {/* Report a bear, rockfall, flooding… from the map (#1295); hidden while a trail card is open. */}
      <ReportIncident leftInset={leftPanelOpen ? 408 : 0} hidden={Boolean(selected) || Boolean(picker) || variants !== null} />
      {picker ? (
        <TrailPickerList
          map={map}
          picker={picker}
          selectedId={selectedId}
          onHover={setPickerHoverId}
          onChoose={choosePickerItem}
          onClose={() => {
            setPicker(null);
            setPickerHoverId(null);
          }}
        />
      ) : null}
      {moved && !hideSearchArea && !selected && !variants ? (
        // At the top, under the phone attribution. Centred on the map; with a panel open on the left (from
        // 768 px: 408 px, plus the 76 px button column on the right) centred in the part left free.
        <div
          className={`absolute top-[88px] left-1/2 z-10 -translate-x-1/2 md:top-3 ${leftPanelOpen ? 'md:left-[calc(408px+(100%-484px)/2)]' : ''}`}
        >
          <Button
            variant="glass"
            tone={tone}
            className="h-12 whitespace-nowrap"
            onClick={searchArea}
          >
            {t('searchArea')}
          </Button>
        </div>
      ) : null}
      {selected && (preview || selected.slug) ? (
        <Preview
          trail={preview}
          tileName={selected.name}
          slug={selected.slug ?? preview?.slug ?? ''}
          leftInset={leftPanelOpen ? 408 : 0}
          onClose={closeCard}
          onBack={
            variants
              ? () => {
                  setSelected(null);
                  setPickerHoverId(null);
                }
              : undefined
          }
        />
      ) : variants ? (
        <VariantsCard
          items={variants}
          trails={trails}
          leftInset={leftPanelOpen ? 408 : 0}
          onHover={setPickerHoverId}
          onChoose={(item) => {
            setPickerHoverId(null);
            setSelected({ id: item.id, slug: item.slug, name: item.name });
          }}
          onClose={closeCard}
        />
      ) : null}
    </>
  );
}

/** Where the card at the bottom of the map sits (one trail, or the trails on a shared line). */
const CARD_SHELL =
  'absolute inset-x-3 bottom-[96px] z-10 mr-[60px] flex max-h-[calc(100%-100px-96px)] flex-col gap-2 overflow-y-auto rounded-md p-3 shadow-raised md:inset-x-auto md:bottom-6 md:mr-0 md:max-h-[calc(100%-48px)] md:w-[min(760px,calc(100%-var(--card-left)-100px))] md:left-[calc(var(--card-left)+(100%-var(--card-left)-76px)/2)] md:-translate-x-1/2';

/** The trails that run on the clicked line (#1085, #1186), in the card at the bottom: pick one. */
function VariantsCard({
  items,
  trails,
  leftInset,
  onHover,
  onChoose,
  onClose,
}: {
  items: PickerItem[];
  trails: readonly TrailSummary[];
  leftInset: number;
  onHover: (id: string | null) => void;
  onChoose: (item: PickerItem) => void;
  onClose: () => void;
}) {
  const t = useTranslations('explore');
  const format = useFormatter();
  const tone = useGlassTone();
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('button')?.focus();
  }, [items]);
  return (
    <section
      aria-label={t('variants.label')}
      style={{ ['--card-left' as string]: `${leftInset}px` }}
      className={`${glassToneClass(tone)} ${CARD_SHELL}`}
      onMouseLeave={() => onHover(null)}
    >
      <div className="-mt-1 -mr-1 flex items-center gap-2">
        <h2 className="flex-1 truncate text-sm font-semibold text-text-muted">
          {t('variants.title', { count: items.length })}
        </h2>
        <button
          type="button"
          aria-label={t('preview.close')}
          onClick={onClose}
          className="mt-press inline-flex size-9 shrink-0 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <p className="text-sm text-text-muted">{t('variants.hint')}</p>
      <ul ref={listRef} className="flex flex-col gap-1">
        {items.map((item, index) => {
          const summary = trails.find(
            (trail) => (item.id !== null && trail.id === item.id) || (item.slug !== null && trail.slug === item.slug),
          );
          const length =
            summary && summary.length_m !== null
              ? t('card.lengthKm', {
                  value: format.number(summary.length_m / 1000, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  }),
                })
              : null;
          return (
            <li key={item.id ?? `${item.slug ?? 'trail'}-${index}`}>
              <button
                type="button"
                disabled={!item.slug && !item.id}
                onMouseEnter={() => onHover(item.id)}
                onFocus={() => onHover(item.id)}
                onBlur={() => onHover(null)}
                onClick={() => onChoose(item)}
                className="mt-press flex min-h-11 w-full items-center gap-3 rounded-control px-2 text-left hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60"
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 shrink-0 rounded-full border border-white"
                  style={{ backgroundColor: item.color }}
                />
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {item.name ?? t('preview.unnamed')}
                </span>
                {length ? (
                  <span className="shrink-0 text-sm text-text-muted tabular-nums">{length}</span>
                ) : null}
                <span aria-hidden="true" className="shrink-0 text-text-muted">
                  ›
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Preview({
  trail,
  tileName,
  slug,
  leftInset,
  onClose,
  onBack,
}: {
  trail: TrailSummary | null;
  tileName: string | null;
  slug: string;
  leftInset: number;
  onClose: () => void;
  /** Set when the card was opened from the list of trails on a shared line: back to the list. */
  onBack?: () => void;
}) {
  const t = useTranslations('explore');
  const tone = useGlassTone();
  // A trail outside the loaded list (another area, a later page, filtered out): its details come
  // from the API, with the same query the trail page uses, so opening it next is instant.
  const query = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    enabled: !trail && slug !== '',
    staleTime: 5 * 60_000,
  });
  const summary: TrailSummary | null =
    trail ?? (query.data ? { ...query.data, start: null, dog_policy: 'unknown' } : null);
  return (
    <section
      aria-label={t('preview.label')}
      // At the bottom, in the middle of the free part of the map (between the open list and the
      // button column). On phones, the width of the screen above the bottom bar.
      style={{ ['--card-left' as string]: `${leftInset}px` }}
      className={`${glassToneClass(tone)} ${CARD_SHELL}`}
    >
      <MapTrailCard
        trail={summary}
        name={tileName ?? t('preview.unnamed')}
        error={query.isError}
        header={
          <div className="-mt-1 -mr-1 flex items-center gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="mt-press -ml-1 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-control px-2 text-sm font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span aria-hidden="true">←</span>
                {t('variants.back')}
              </button>
            ) : null}
            <h2 className="flex-1 truncate text-sm font-semibold text-text-muted">
              {t('preview.label')}
            </h2>
            <button
              type="button"
              aria-label={t('preview.close')}
              onClick={onClose}
              className="mt-press inline-flex size-9 shrink-0 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        }
        footer={
          <div className="flex flex-col gap-2">
            <TrailAlertWarning
              slug={slug}
              href={`/trails/${encodeURIComponent(slug)}#${TRAIL_ALERTS_ANCHOR}`}
              showFailure
            />
            <Button asChild variant="glassPrimary" className="w-full">
              <Link href={`/trails/${encodeURIComponent(slug)}`}>{t('preview.open')}</Link>
            </Button>
          </div>
        }
      />
    </section>
  );
}


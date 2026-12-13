'use client';

import type { Map as MapLibreMap, MapGeoJSONFeature, MapLayerMouseEvent } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';
import { Link } from '@/i18n/navigation';
import { Button, MarkingBadge } from '@montaro/ui';
import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { useLocale } from 'next-intl';

import { trailColor, trailWidth } from '@montaro/map-style';

import {
  useMap,
  useMapClick,
  useMapConfig,
  useMapLayer,
  withDataVersion,
} from '../map';
import { usePoiHover } from './usePoiHover';
import { type Bbox, clampBbox, parseBbox, type TrailSummary } from './api';

export const HIGHLIGHT_SOURCE = 'explore-highlight';
export const HIGHLIGHT_LINE = 'explore-highlight-line';
export const HIGHLIGHT_CASING = 'explore-highlight-casing';
export const STARTS_SOURCE = 'explore-starts';
export const CLUSTERS_LAYER = 'explore-clusters';
export const STARTS_LAYER = 'explore-start-points';
export const STARTS_HIGHLIGHT_LAYER = 'explore-start-highlight';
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

const NOTHING: ['==', ['get', 'trail_id'], string] = ['==', ['get', 'trail_id'], ''];

function startsCollection(trails: readonly TrailSummary[]) {
  return {
    type: 'FeatureCollection' as const,
    features: trails.flatMap((trail) =>
      trail.start
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: trail.start.coordinates },
              properties: { trail_id: trail.id, slug: trail.slug },
            },
          ]
        : [],
    ),
  };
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

  const trailsUrl = config.data ? withDataVersion(config.data).sources.trails : null;
  const starts = useMemo(() => startsCollection(trails), [trails]);

  // The highlight of the focused card: the trail line, found by `trail_id` in the vector tiles.
  useMapLayer({
    id: HIGHLIGHT_SOURCE,
    group: 'trails',
    // Under the marking symbols and the points of interest, so the icons stay on top.
    beforeId: 'trails-marking-symbols',
    source: { type: 'vector', url: trailsUrl ?? '' },
    layers: trailsUrl
      ? [
          {
            id: HIGHLIGHT_CASING,
            type: 'line',
            'source-layer': 'trail_lines',
            filter: NOTHING,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#ffffff', 'line-width': trailWidth(4) as never },
          },
          {
            id: HIGHLIGHT_LINE,
            type: 'line',
            'source-layer': 'trail_lines',
            filter: NOTHING,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            // The trail's own marking colour, opaque and a little wider than the see-through
            // trails under it (#637).
            paint: { 'line-color': trailColor() as never, 'line-width': trailWidth(1.5) as never },
          },
        ]
      : [],
  });

  useMapLayer({
    id: STARTS_SOURCE,
    group: 'trailheads',
    // Fewer, larger groups that open into start points from zoom 10 (#626).
    source: { type: 'geojson', data: starts, cluster: true, clusterRadius: 80, clusterMaxZoom: 9 },
    layers: [
      {
        id: CLUSTERS_LAYER,
        type: 'circle',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#1e5bb8',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 24],
        },
      },
      {
        id: STARTS_LAYER,
        type: 'circle',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': '#1e5bb8',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-radius': 6,
        },
      },
      {
        id: STARTS_HIGHLIGHT_LAYER,
        type: 'circle',
        filter: NOTHING,
        paint: {
          'circle-color': '#ffffff',
          'circle-stroke-color': '#101915',
          'circle-stroke-width': 3,
          'circle-radius': 10,
        },
      },
    ],
  });

  // New data for the start points.
  useEffect(() => {
    const source = map?.getSource(STARTS_SOURCE) as
      { setData?: (data: unknown) => void } | undefined;
    source?.setData?.(starts);
  }, [map, starts]);

  // The trail under the pointer, on the map.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  useEffect(() => {
    if (!map) return;
    const canvas = map.getCanvas();
    const onMove = (event: MapLayerMouseEvent) => {
      const starts = map.getLayer(STARTS_LAYER)
        ? map.queryRenderedFeatures(event.point, { layers: [STARTS_LAYER] })
        : [];
      const feature = starts[0] ?? nearestTrailFeature(map, event.point);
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

  // The highlight follows the focused card, the hovered trail and the selected one.
  const { styleVersion } = useMap();
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const ids = [...new Set([highlightedId, hoveredId, selectedId])].filter((id): id is string =>
      Boolean(id),
    );
    const filter = ids.length > 0 ? ['in', ['get', 'trail_id'], ['literal', ids]] : NOTHING;
    for (const layer of [HIGHLIGHT_CASING, HIGHLIGHT_LINE, STARTS_HIGHLIGHT_LAYER]) {
      if (map.getLayer(layer)) map.setFilter(layer, filter as never);
    }
  }, [map, styleVersion, highlightedId, hoveredId, selectedId]);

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

  useMapClick([CLUSTERS_LAYER], (event: MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    const clusterId = feature?.properties?.cluster_id as number | undefined;
    const source = map?.getSource(STARTS_SOURCE) as
      { getClusterExpansionZoom?: (id: number) => Promise<number> } | undefined;
    if (!map || clusterId === undefined || !source?.getClusterExpansionZoom) return;
    const center = (feature?.geometry as { coordinates: [number, number] }).coordinates;
    void source.getClusterExpansionZoom(clusterId).then((zoom) => {
      ownMove.current = true;
      map.easeTo({ center, zoom, animate: !reducedMotion });
    });
  });

  // A click on a start point, or a few pixels from a trail line, opens the short summary.
  useMapClick([STARTS_LAYER], (event: MapLayerMouseEvent) => {
    selectFeature(event.features?.[0]);
  });
  useEffect(() => {
    if (!map) return;
    const onClick = (event: MapLayerMouseEvent) => {
      const onPoint = [CLUSTERS_LAYER, STARTS_LAYER].some(
        (id) => map.getLayer(id) && map.queryRenderedFeatures(event.point, { layers: [id] }).length > 0,
      );
      if (onPoint) return;
      selectFeature(nearestTrailFeature(map, event.point));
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

  // The card closes on a click on the map outside any trail (a drag or zoom does not fire `click`)
  // and on Escape. A click on a trail or cluster is handled by the handlers above.
  const cardOpen = selected !== null;
  useEffect(() => {
    if (!map || !cardOpen) return;
    const onMapClick = (event: { point: { x: number; y: number } }) => {
      const layers = [CLUSTERS_LAYER, STARTS_LAYER, ...TRAIL_LINE_LAYERS].filter((id) =>
        map.getLayer(id),
      );
      const hit = layers.length > 0 && map.queryRenderedFeatures(
        [event.point.x, event.point.y],
        { layers },
      ).length > 0;
      if (!hit) setSelected(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    map.on('click', onMapClick);
    window.addEventListener('keydown', onKey);
    return () => {
      map.off('click', onMapClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [map, cardOpen]);

  const previewOpen = Boolean(selected);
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
      {moved && !hideSearchArea && !selected ? (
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
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

function Preview({
  trail,
  tileName,
  slug,
  onClose,
}: {
  trail: TrailSummary | null;
  tileName: string | null;
  slug: string;
  onClose: () => void;
}) {
  const t = useTranslations('explore');
  const tone = useGlassTone();
  const locale = useLocale() as MarkingLocale;
  const marking = trail?.marking ?? null;
  return (
    <section
      aria-label={t('preview.label')}
      className={`${glassToneClass(tone)} mt-glass-sheet absolute inset-x-3 top-[100px] z-10 flex max-h-[calc(100%-100px-96px)] flex-col gap-3 overflow-y-auto rounded-md p-4 mr-[60px] md:mr-0 md:right-auto md:bottom-[88px] md:left-[408px] md:top-auto md:max-h-[calc(100%-88px-84px)] md:w-80`}
    >
      <div className="flex items-start gap-2">
        <h2 className="flex-1 text-base font-semibold">{trail?.name ?? tileName ?? t('preview.unnamed')}</h2>
        <button
          type="button"
          aria-label={t('preview.close')}
          onClick={onClose}
          className="mt-press inline-flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      {trail ? (
        <MarkingBadge size="sm" marking={marking} label={markingLabel(marking, locale)} />
      ) : null}
      <Button asChild variant="glassPrimary" size="xl">
        <Link href={`/trails/${encodeURIComponent(slug)}`}>{t('preview.open')}</Link>
      </Button>
    </section>
  );
}

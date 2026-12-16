'use client';

import { Button } from '@montaro/ui';
import type {
  GeoJSONSource,
  LngLatBoundsLike,
  MapLayerMouseEvent,
  MapLayerTouchEvent,
} from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { CAMP_ICON } from '@/features/planner-camps/icons';
import { type MapLayerInput, useMap, useMapConfig, useMapLayer } from '@/features/map';

import { markerLabel } from './coords';
import { failedPoint } from './errors';
import { insertionIndex } from './geometry';
import { usePlannerStore } from './store';
import type { Camp, Waypoint } from './types';

const GROUP = 'planner';
const ROUTE_SOURCE = 'planner-route';
const POINTS_SOURCE = 'planner-points';
const ROUTE_LAYER = 'planner-route-line';
const LOADED_LAYER = 'planner-loaded-line';
const ROUTE_HIT_LAYER = 'planner-route-hit';
const POINTS_LAYER = 'planner-points-circle';
const LABELS_LAYER = 'planner-points-label';
const CAMPS_SOURCE = 'planner-camps';
const CAMPS_LAYER = 'planner-camps-circle';

/** Space kept around a trail when the map frames it, in pixels. */
const FIT_PADDING_PX = 48;
const FIT_MAX_ZOOM = 15;

/** A press that moves less than this many pixels is a tap, not a drag. */
const DRAG_THRESHOLD_PX = 5;
/** A click this soon after a drag ended is the end of the drag, not a new point. */
const CLICK_AFTER_DRAG_MS = 300;

// Colours that read on the light, dark and sun map styles (white outlines carry the shapes).
const ROUTE_COLOR = '#0b5cad';
const POINT_COLOR = '#1d4ed8';
const ERROR_COLOR = '#b91c1c';
const CAMP_COLOR = '#c2410c';

type Position = [number, number];
interface Feature {
  type: 'Feature';
  properties: Record<string, string | boolean>;
  geometry:
    { type: 'Point'; coordinates: number[] } | { type: 'LineString'; coordinates: number[][] };
}
interface Collection {
  type: 'FeatureCollection';
  features: Feature[];
}

function emptyCollection(features: Feature[] = []): Collection {
  return { type: 'FeatureCollection', features };
}

export function pointsData(
  waypoints: readonly Waypoint[],
  failedIndex: number | undefined,
  override?: { id: string; lon: number; lat: number },
): Collection {
  return emptyCollection(
    waypoints.map((point, index) => {
      const moved = override && override.id === point.id ? override : null;
      const lon = moved ? moved.lon : (point.snapped?.lon ?? point.lon);
      const lat = moved ? moved.lat : (point.snapped?.lat ?? point.lat);
      return {
        type: 'Feature',
        properties: {
          id: point.id,
          label: markerLabel(index, waypoints.length),
          failed: failedIndex === index,
        },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      };
    }),
  );
}

function campsData(camps: readonly Camp[]): Collection {
  return emptyCollection(
    camps.map(({ id, kind, lon, lat }) => ({
      type: 'Feature',
      properties: { id, icon: `poi-${CAMP_ICON[kind]}` },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    })),
  );
}

function routeData(
  route: number[][] | null,
  loaded: number[][] | null,
  ghost: Position | null,
): Collection {
  const features: Feature[] = [];
  if (loaded) {
    features.push({
      type: 'Feature',
      properties: { kind: 'loaded' },
      geometry: { type: 'LineString', coordinates: loaded },
    });
  }
  if (route) {
    features.push({
      type: 'Feature',
      properties: { kind: 'route' },
      geometry: { type: 'LineString', coordinates: route },
    });
  }
  if (ghost) {
    features.push({
      type: 'Feature',
      properties: { kind: 'ghost' },
      geometry: { type: 'Point', coordinates: ghost },
    });
  }
  return emptyCollection(features);
}

/** The box around a line, or `null` for a line with fewer than two usable positions. */
function lineBounds(coordinates: readonly number[][]): LngLatBoundsLike | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  let count = 0;
  for (const position of coordinates) {
    const [lon, lat] = position;
    if (lon === undefined || lat === undefined || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      continue;
    }
    west = Math.min(west, lon);
    south = Math.min(south, lat);
    east = Math.max(east, lon);
    north = Math.max(north, lat);
    count += 1;
  }
  return count >= 2
    ? [
        [west, south],
        [east, north],
      ]
    : null;
}

type Drag =
  | { kind: 'move'; id: string; startX: number; startY: number; moved: boolean }
  | { kind: 'insert'; index: number; startX: number; startY: number; moved: boolean };

type PointerEvent = MapLayerMouseEvent | MapLayerTouchEvent;

/**
 * The planner on the map: the route and the numbered markers (drawn with `useMapLayer`). A click or
 * tap adds a point, a marker is dragged to move it or tapped to delete it, and dragging the route
 * line inserts a point.
 */
export function PlannerMap() {
  const t = useTranslations('planner');
  const tTrip = useTranslations('planner-trip');
  const { map, styleVersion, reducedMotion } = useMap();
  const glyphs = useMapConfig().data?.glyphs;
  const waypoints = usePlannerStore((state) => state.waypoints);
  const route = usePlannerStore((state) => state.route);
  const loadedGeometry = usePlannerStore((state) => state.loadedGeometry);
  const error = usePlannerStore((state) => state.error);
  const camps = usePlannerStore((state) => state.camps);
  const placing = usePlannerStore((state) => state.placing);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const failedIndex = failedPoint(error);
  const points = useMemo(() => pointsData(waypoints, failedIndex), [waypoints, failedIndex]);
  const campPoints = useMemo(() => campsData(camps), [camps]);
  const lines = useMemo(
    () => routeData(route?.geometry.coordinates ?? null, loadedGeometry?.coordinates ?? null, null),
    [route, loadedGeometry],
  );

  useMapLayer({
    id: ROUTE_SOURCE,
    group: GROUP,
    source: { type: 'geojson', data: lines },
    layers: [
      {
        id: LOADED_LAYER,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'loaded'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 4, 'line-dasharray': [2, 2] },
      },
      {
        id: `${ROUTE_LAYER}-casing`,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'route'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 9 },
      },
      {
        id: ROUTE_LAYER,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'route'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 5 },
      },
      {
        id: ROUTE_HIT_LAYER,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'route'],
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 22, 'line-opacity': 0 },
      },
      {
        id: 'planner-ghost',
        type: 'circle',
        filter: ['==', ['get', 'kind'], 'ghost'],
        paint: {
          'circle-radius': 9,
          'circle-color': POINT_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
    ],
  });

  const labelLayers: MapLayerInput[] = glyphs
    ? [
        {
          id: LABELS_LAYER,
          type: 'symbol',
          layout: {
            'text-field': ['case', ['get', 'failed'], '!', ['get', 'label']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 14,
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: { 'text-color': '#ffffff' },
        },
      ]
    : [];

  useMapLayer({
    id: POINTS_SOURCE,
    group: GROUP,
    source: { type: 'geojson', data: points },
    layers: [
      {
        id: POINTS_LAYER,
        type: 'circle',
        paint: {
          'circle-radius': ['case', ['get', 'failed'], 17, 14],
          'circle-color': ['case', ['get', 'failed'], ERROR_COLOR, POINT_COLOR],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['case', ['get', 'failed'], 4, 3],
        },
      },
      ...labelLayers,
    ],
  });

  // Places to camp (#1424): the symbol of the POI map on a white disc with an orange ring, so a
  // camp of the plan is not taken for a hut or a camp site of the map.
  useMapLayer({
    id: CAMPS_SOURCE,
    group: GROUP,
    source: { type: 'geojson', data: campPoints },
    layers: [
      {
        id: CAMPS_LAYER,
        type: 'circle',
        paint: {
          'circle-radius': 17,
          'circle-color': '#ffffff',
          'circle-stroke-color': CAMP_COLOR,
          'circle-stroke-width': 3,
        },
      },
      {
        id: 'planner-camps-icon',
        type: 'symbol',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': 0.85,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
    ],
  });

  // While a camp is being placed, the pointer says that the next press puts it.
  useEffect(() => {
    if (!map || !placing) return;
    const canvas = map.getCanvas();
    const before = canvas.style.cursor;
    canvas.style.cursor = 'crosshair';
    // On a phone the kinds are far below the map: bring it back, so that it can be pressed.
    const container = map.getContainer();
    const { top, bottom } = container.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) {
      container.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    return () => {
      canvas.style.cursor = before;
    };
  }, [map, placing]);

  // Frames the map on a plan loaded from a trail (`?from_trail`): once on the trail line, then once
  // on the route calculated from its points. Only when the map is ready and the user has not moved
  // the map by hand; a new loaded trail starts over.
  const framing = useRef<{ geometry: object | null; route: boolean }>({
    geometry: null,
    route: false,
  });
  const userMoved = useRef(false);
  useEffect(() => {
    if (!map) return;
    const onMoveStart = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) userMoved.current = true;
    };
    map.on('movestart', onMoveStart);
    return () => {
      map.off('movestart', onMoveStart);
    };
  }, [map]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !loadedGeometry) return;
    if (framing.current.geometry === loadedGeometry) return;
    framing.current = { geometry: loadedGeometry, route: false };
    userMoved.current = false;
    const box = lineBounds(loadedGeometry.coordinates);
    if (box) {
      map.fitBounds(box, {
        padding: FIT_PADDING_PX,
        maxZoom: FIT_MAX_ZOOM,
        animate: !reducedMotion,
      });
    }
  }, [map, styleVersion, reducedMotion, loadedGeometry]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !route || !loadedGeometry) return;
    if (framing.current.geometry !== loadedGeometry || framing.current.route) return;
    framing.current.route = true;
    if (userMoved.current) return;
    const box = lineBounds(route.geometry.coordinates);
    if (box) {
      map.fitBounds(box, {
        padding: FIT_PADDING_PX,
        maxZoom: FIT_MAX_ZOOM,
        animate: !reducedMotion,
      });
    }
  }, [map, styleVersion, reducedMotion, route, loadedGeometry]);

  // Keeps the sources current after the first load (the layers read their data once).
  useEffect(() => {
    if (!map) return;
    (map.getSource(POINTS_SOURCE) as GeoJSONSource | undefined)?.setData(points);
    (map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData(lines);
    (map.getSource(CAMPS_SOURCE) as GeoJSONSource | undefined)?.setData(campPoints);
  }, [map, points, lines, campPoints]);

  useEffect(() => {
    if (!map) return;
    let drag: Drag | null = null;
    let lastDragEnd = 0;
    const store = usePlannerStore;

    const setPoints = (data: Collection) =>
      (map.getSource(POINTS_SOURCE) as GeoJSONSource | undefined)?.setData(data);
    const setLines = (data: Collection) =>
      (map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData(data);
    // Draws the plan as it is in the store (after a drag, committed or not).
    const restore = () => {
      const state = store.getState();
      const failed = failedPoint(state.error);
      setPoints(pointsData(state.waypoints, failed));
      setLines(
        routeData(
          state.route?.geometry.coordinates ?? null,
          state.loadedGeometry?.coordinates ?? null,
          null,
        ),
      );
    };

    const begin = (event: PointerEvent, next: Drag | null) => {
      // A camp can be put right on a point or on the route: the press is not a drag then.
      if (drag || !next || store.getState().placing) return;
      event.preventDefault();
      drag = next;
    };

    const onMarkerDown = (event: PointerEvent) => {
      const id: unknown = event.features?.[0]?.properties?.id;
      if (typeof id !== 'string') return;
      begin(event, {
        kind: 'move',
        id,
        startX: event.point.x,
        startY: event.point.y,
        moved: false,
      });
    };

    const onRouteDown = (event: PointerEvent) => {
      const { route: current, waypoints: all } = store.getState();
      if (!current) return;
      const at = insertionIndex(
        current.geometry.coordinates,
        all.map((point) => [point.snapped?.lon ?? point.lon, point.snapped?.lat ?? point.lat]),
        [event.lngLat.lng, event.lngLat.lat],
      );
      begin(
        event,
        at === null
          ? null
          : {
              kind: 'insert',
              index: at,
              startX: event.point.x,
              startY: event.point.y,
              moved: false,
            },
      );
    };

    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      const distance = Math.hypot(event.point.x - drag.startX, event.point.y - drag.startY);
      if (!drag.moved && distance < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      const { lng, lat } = event.lngLat;
      const state = store.getState();
      if (drag.kind === 'move') {
        setPoints(pointsData(state.waypoints, undefined, { id: drag.id, lon: lng, lat }));
      } else {
        setLines(routeData(state.route?.geometry.coordinates ?? null, null, [lng, lat]));
      }
    };

    const onEnd = (event: PointerEvent) => {
      const current = drag;
      drag = null;
      if (!current) return;
      const { lng, lat } = event.lngLat.wrap();
      if (current.moved) {
        lastDragEnd = Date.now();
        if (current.kind === 'move') store.getState().moveWaypoint(current.id, lng, lat);
        else store.getState().insertWaypoint(current.index, lng, lat);
      } else if (current.kind === 'move') {
        lastDragEnd = Date.now();
        setSelectedId(current.id);
      }
      restore();
    };

    const onCancel = () => {
      drag = null;
      restore();
    };

    const onClick = (event: MapLayerMouseEvent) => {
      if (Date.now() - lastDragEnd < CLICK_AFTER_DRAG_MS) return;
      const { placing: kind } = store.getState();
      if (kind) {
        const at = event.lngLat.wrap();
        store.getState().addCamp({ lon: at.lng, lat: at.lat, kind });
        return;
      }
      if (map.getLayer(CAMPS_LAYER)) {
        const camp = map.queryRenderedFeatures(event.point, { layers: [CAMPS_LAYER] })[0];
        const id: unknown = camp?.properties?.id;
        if (typeof id === 'string') {
          setSelectedId(id);
          return;
        }
      }
      const layers = [POINTS_LAYER, ROUTE_HIT_LAYER].filter((id) => map.getLayer(id));
      if (layers.length > 0 && map.queryRenderedFeatures(event.point, { layers }).length > 0) {
        return;
      }
      setSelectedId(null);
      // Wrapped: on a copy of the world the map gives longitudes over 180, which are not valid.
      const { lng, lat } = event.lngLat.wrap();
      store.getState().addWaypoint(lng, lat);
    };

    map.on('mousedown', [POINTS_LAYER], onMarkerDown);
    map.on('touchstart', [POINTS_LAYER], onMarkerDown);
    map.on('mousedown', [ROUTE_HIT_LAYER], onRouteDown);
    map.on('touchstart', [ROUTE_HIT_LAYER], onRouteDown);
    map.on('mousemove', onMove);
    map.on('touchmove', onMove);
    map.on('mouseup', onEnd);
    map.on('touchend', onEnd);
    map.on('touchcancel', onCancel);
    map.on('click', onClick);
    return () => {
      map.off('mousedown', [POINTS_LAYER], onMarkerDown);
      map.off('touchstart', [POINTS_LAYER], onMarkerDown);
      map.off('mousedown', [ROUTE_HIT_LAYER], onRouteDown);
      map.off('touchstart', [ROUTE_HIT_LAYER], onRouteDown);
      map.off('mousemove', onMove);
      map.off('touchmove', onMove);
      map.off('mouseup', onEnd);
      map.off('touchend', onEnd);
      map.off('touchcancel', onCancel);
      map.off('click', onClick);
    };
  }, [map]);

  const selectedIndex = waypoints.findIndex((point) => point.id === selectedId);
  const selected = selectedIndex >= 0 ? waypoints[selectedIndex] : undefined;
  const camp = camps.find((item) => item.id === selectedId);

  if (placing) {
    return (
      <div className="absolute top-2 left-2 flex max-w-[calc(100%-4.5rem)] flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2 text-text shadow-raised">
        <span className="px-2 font-medium">
          {tTrip('camps.onMap', { kind: tTrip(`camps.kind.${placing}`) })}
        </span>
        <Button variant="secondary" onClick={() => usePlannerStore.getState().setPlacing(null)}>
          {tTrip('camps.cancel')}
        </Button>
      </div>
    );
  }

  if (camp) {
    const kind = tTrip(`camps.kind.${camp.kind}`);
    return (
      <div
        role="dialog"
        aria-label={kind}
        className="absolute top-2 left-2 flex items-center gap-2 rounded-lg border border-border bg-surface p-2 text-text shadow-raised"
      >
        <span className="px-2 font-medium">{kind}</span>
        <Button
          variant="danger"
          onClick={() => {
            usePlannerStore.getState().removeCamp(camp.id);
            setSelectedId(null);
          }}
        >
          {tTrip('remove')}
        </Button>
        <Button variant="secondary" onClick={() => setSelectedId(null)}>
          {t('selected.close')}
        </Button>
      </div>
    );
  }

  return selected ? (
    <div
      role="dialog"
      aria-label={t('selected.title', { n: selectedIndex + 1 })}
      className="absolute top-2 left-2 flex items-center gap-2 rounded-lg border border-border bg-surface p-2 text-text shadow-raised"
    >
      <span className="px-2 font-medium">{t('selected.title', { n: selectedIndex + 1 })}</span>
      <Button
        variant="danger"
        onClick={() => {
          usePlannerStore.getState().removeWaypoint(selected.id);
          setSelectedId(null);
        }}
      >
        {t('selected.remove')}
      </Button>
      <Button variant="secondary" onClick={() => setSelectedId(null)}>
        {t('selected.close')}
      </Button>
    </div>
  ) : null;
}

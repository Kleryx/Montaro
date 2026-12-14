'use client';

import type { MapGeoJSONFeature, MapMouseEvent, MapTouchEvent, Marker } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { useMap } from '../map';

/** The symbols that show their name on a long press: points of interest, peaks and trailheads. */
const LAYERS = ['pois', 'peaks', 'trailheads-points'] as const;
/** How long the press lasts before the name appears. */
const HOLD_MS = 1000;
/** A move larger than this (in px) is a drag of the map, not a press. */
const MOVE_TOLERANCE_PX = 8;

/**
 * Hold a point of interest on the map (#1088): after a second its name appears above it, in a small
 * label (the translated category when it has no name). Not on trail markings or lines. The label
 * goes on release, on a move or a zoom; dragging the map cancels the press, and the click that ends
 * a long press does not open the place.
 */
export function usePoiLongPress(): void {
  const { map, styleVersion } = useMap();
  const locale = useLocale();
  const t = useTranslations('explore.poiName');
  const places = useTranslations('places.category');

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    let timer: number | null = null;
    let start: { x: number; y: number } | null = null;
    let label: Marker | null = null;
    let cancelled = false;

    const nameOf = (feature: MapGeoJSONFeature): string => {
      const props = (feature.properties ?? {}) as Record<string, unknown>;
      const keys = locale === 'ro' ? ['name:ro', 'name'] : ['name:en', 'name_en', 'name'];
      for (const key of keys) {
        const value = props[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
      }
      if (feature.layer.id === 'trailheads-points') return t('trailhead');
      const category = typeof props.category === 'string' ? props.category : '';
      return category && places.has(category) ? places(category) : t('unknown');
    };

    const clearTimer = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      start = null;
    };
    const hide = () => {
      clearTimer();
      label?.remove();
      label = null;
    };

    // The click that ends a long press would open the place: it is stopped before MapLibre sees it.
    const swallowNextClick = () => {
      const stop = (event: Event) => {
        event.stopPropagation();
        event.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 600);
    };

    const onDown = (event: MapMouseEvent | MapTouchEvent) => {
      hide();
      if ('originalEvent' in event && event.originalEvent instanceof MouseEvent) {
        if (event.originalEvent.button !== 0) return;
      }
      if ('points' in event && event.points.length !== 1) return;
      const layers = LAYERS.filter((id) => map.getLayer(id));
      if (layers.length === 0) return;
      const feature = map.queryRenderedFeatures(event.point, { layers: [...layers] })[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const [lng, lat] = feature.geometry.coordinates as [number, number];
      const name = nameOf(feature);
      start = { x: event.point.x, y: event.point.y };
      timer = window.setTimeout(() => {
        timer = null;
        if (cancelled) return;
        const element = document.createElement('div');
        element.setAttribute('role', 'status');
        element.className =
          'pointer-events-none max-w-56 rounded-md bg-surface px-2.5 py-1 text-sm font-semibold text-text shadow-raised';
        element.textContent = name;
        void import('maplibre-gl').then(({ Marker: MapMarker }) => {
          if (cancelled || start === null) return;
          label = new MapMarker({ element, anchor: 'bottom', offset: [0, -16] })
            .setLngLat([lng, lat])
            .addTo(map);
        });
        swallowNextClick();
      }, HOLD_MS);
    };

    const onMove = (event: MapMouseEvent | MapTouchEvent) => {
      if (!start) return;
      const dx = event.point.x - start.x;
      const dy = event.point.y - start.y;
      if (dx * dx + dy * dy > MOVE_TOLERANCE_PX * MOVE_TOLERANCE_PX) hide();
    };

    // On a touch screen a long press also opens the browser's menu: not over a symbol that shows its name.
    const canvas = map.getCanvasContainer();
    const onContextMenu = (event: Event) => {
      if (start !== null || label !== null) event.preventDefault();
    };

    map.on('mousedown', onDown);
    map.on('touchstart', onDown);
    map.on('mousemove', onMove);
    map.on('touchmove', onMove);
    map.on('mouseup', hide);
    map.on('touchend', hide);
    map.on('touchcancel', hide);
    map.on('dragstart', hide);
    map.on('zoomstart', hide);
    canvas.addEventListener('contextmenu', onContextMenu);
    return () => {
      cancelled = true;
      hide();
      map.off('mousedown', onDown);
      map.off('touchstart', onDown);
      map.off('mousemove', onMove);
      map.off('touchmove', onMove);
      map.off('mouseup', hide);
      map.off('touchend', hide);
      map.off('touchcancel', hide);
      map.off('dragstart', hide);
      map.off('zoomstart', hide);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [map, styleVersion, locale, t, places]);
}

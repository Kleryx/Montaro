'use client';

import { MARKING_FILL } from '@montaro/ui';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { HazardMapPicker } from '@/features/hazards';
import { MapView, useMap, useMapLayer } from '@/features/map';
import { TerrainToggle } from '@/features/map-terrain';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';
import { pointAtDistance } from './format';

const TRAIL_SOURCE = 'trail-page-line';
/** Spruce (#604): the markers, and the line when the marking colour is not known. */
const SPRUCE = '#17251E';
const HIGHLIGHT_SOURCE = 'trail-page-highlight';

type Position = [number, number];

function startAndEnd(trail: TrailDetail): { start: Position | null; end: Position | null } {
  const parts = trail.geometry?.coordinates ?? [];
  const first = parts.find((part) => part.length > 0)?.[0];
  const lastPart = [...parts].reverse().find((part) => part.length > 0);
  const last = lastPart?.[lastPart.length - 1];
  return {
    start: first ? [first[0] as number, first[1] as number] : null,
    end: last ? [last[0] as number, last[1] as number] : null,
  };
}

/** Adds a DOM marker with a visible text (never colour alone) and removes it on cleanup. */
function useDomMarkers(
  markers: {
    id: string;
    poiId?: string;
    position: Position;
    text: string;
    label: string;
    variant: string;
    /** For a flag: drawn pointing left, so a loop's finish does not hide its start. */
    mirrored?: boolean;
  }[],
) {
  const { map, styleVersion } = useMap();
  const { activePoiId, setActivePoiId, selectPoi } = useTrailPage();
  // The visible badge of each place marker, inside the element MapLibre positions.
  const elements = useRef(new Map<string, HTMLElement>());
  const handlers = useRef({ setActivePoiId, selectPoi });
  handlers.current = { setActivePoiId, selectPoi };
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    let cancelled = false;
    const created: Marker[] = [];
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      if (cancelled) return;
      for (const item of markers) {
        const element = document.createElement('div');
        // The badge is a child: MapLibre places `element` with `transform`, and any `scale` on it
        // would scale that offset too, so a highlighted marker jumped away from its spot (#1316).
        const badge = document.createElement('div');
        element.appendChild(badge);
        element.setAttribute('aria-label', item.label);
        const poiId = item.poiId;
        if (poiId) {
          // A place marker is a button: hover and focus light the list row, a click selects it.
          element.setAttribute('role', 'button');
          element.tabIndex = 0;
          element.style.cursor = 'pointer';
          element.addEventListener('mouseenter', () => handlers.current.setActivePoiId(poiId));
          element.addEventListener('mouseleave', () => handlers.current.setActivePoiId(null));
          element.addEventListener('focus', () => handlers.current.setActivePoiId(poiId));
          element.addEventListener('blur', () => handlers.current.setActivePoiId(null));
          element.addEventListener('click', () => {
            handlers.current.selectPoi(poiId);
            document
              .getElementById(`trail-poi-${poiId}`)
              ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          });
          element.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            element.click();
          });
          elements.current.set(poiId, badge);
        } else {
          element.setAttribute('role', 'img');
        }
        element.dataset.testid = `trail-marker-${item.id}`;
        element.className = `trail-marker trail-marker-${item.variant}`;
        if (item.variant === 'start' || item.variant === 'finish') {
          // A flag on a pole, its foot (a small dot) on the exact point.
          badge.innerHTML = flagSvg(item.variant);
          badge.style.cssText = `width:32px;height:36px;filter:drop-shadow(0 1px 2px rgba(23,37,30,.45));${
            item.mirrored ? 'transform:scaleX(-1);' : ''
          }`;
          created.push(
            new MapMarker({
              element,
              anchor: item.mirrored ? 'bottom-right' : 'bottom-left',
              offset: [item.mirrored ? 6 : -6, 4],
              // With 3D relief MapLibre fades a marker behind a hill; the flags stay readable.
              opacityWhenCovered: '1',
            })
              .setLngLat(item.position)
              .addTo(map),
          );
          continue;
        }
        badge.textContent = item.text;
        badge.style.cssText =
          'display:flex;align-items:center;justify-content:center;min-width:28px;height:28px;' +
          'padding:0 6px;border-radius:14px;border:2px solid #fff;font:600 13px sans-serif;' +
          `color:#fff;background:${SPRUCE};box-shadow:0 1px 4px rgba(23,37,30,.35);`;
        created.push(
          new MapMarker({ element, opacityWhenCovered: '1' }).setLngLat(item.position).addTo(map),
        );
      }
    });
    return () => {
      cancelled = true;
      for (const marker of created) marker.remove();
      elements.current.clear();
    };
  }, [map, styleVersion, markers]);

  // The marker of the hovered place is larger and ringed (not colour alone).
  useEffect(() => {
    for (const [id, badge] of elements.current) {
      const active = id === activePoiId;
      // Only the badge grows, around its own centre; the marker element MapLibre moves with
      // `transform` is left alone, so the badge stays on its spot (#1166, #1316).
      badge.style.scale = active ? '1.3' : '';
      badge.style.outline = active ? '3px solid #F2B705' : '';
      const marker = badge.parentElement;
      if (marker) marker.style.zIndex = active ? '2' : '';
    }
  }, [activePoiId, markers, map, styleVersion]);
}

/** A flag, 32 × 36: green for the start, chequered for the finish. Its foot is at (6, 32). */
function flagSvg(kind: 'start' | 'finish'): string {
  const cells: string[] = [];
  if (kind === 'finish') {
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if ((row + col) % 2 === 0) {
          cells.push(`<rect x="${7 + col * 4.6}" y="${3 + row * 4.6}" width="4.6" height="4.6" fill="#111"/>`);
        }
      }
    }
  }
  const cloth =
    kind === 'start'
      ? `<rect x="7" y="3" width="23" height="13.8" rx="1.5" fill="#2E9E5B" stroke="#fff" stroke-width="1.5"/>`
      : `<rect x="7" y="3" width="23" height="13.8" rx="1.5" fill="#fff"/>${cells.join('')}<rect x="7" y="3" width="23" height="13.8" rx="1.5" fill="none" stroke="#111" stroke-width="1.2"/>`;
  return (
    `<svg viewBox="0 0 32 36" width="32" height="36" aria-hidden="true">` +
    `<path d="M6 32V2.5" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M6 32V2.5" stroke="#17251E" stroke-width="2" stroke-linecap="round"/>` +
    cloth +
    `<circle cx="6" cy="32" r="3.2" fill="#fff" stroke="#17251E" stroke-width="1.6"/>` +
    `</svg>`
  );
}

function TrailLayers({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { map } = useMap();
  const { highlightedDistance } = useTrailPage();
  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);
  const markingColor = trail.marking?.color;
  const lineColor =
    markingColor && markingColor !== 'unknown' && markingColor !== 'other'
      ? MARKING_FILL[markingColor]
      : SPRUCE;

  useMapLayer({
    id: TRAIL_SOURCE,
    group: 'trail-page',
    // Below the marking symbols of the style, so the markings stay on top of the line.
    beforeId: 'trails-marking-symbols',
    source: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'MultiLineString', coordinates: parts },
      },
    },
    layers: [
      {
        id: `${TRAIL_SOURCE}-casing`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8 },
      },
      {
        id: `${TRAIL_SOURCE}-line`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': lineColor, 'line-width': 4 },
      },
    ],
  });

  useMapLayer({
    id: HIGHLIGHT_SOURCE,
    group: 'trail-page',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${HIGHLIGHT_SOURCE}-dot`,
        type: 'circle',
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 4,
          'circle-stroke-color': SPRUCE,
        },
      },
    ],
  });

  // Moves the highlight; also after a style change, which adds the empty source again.
  const { styleVersion } = useMap();
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = (map as MapLibreMap).getSource(HIGHLIGHT_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    const point = highlightedDistance === null ? null : pointAtDistance(parts, highlightedDistance);
    source.setData({
      type: 'FeatureCollection',
      features: point
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: point } }]
        : [],
    });
  }, [map, styleVersion, highlightedDistance, parts]);

  // A click on a place (list or marker) centres the map on it, zooming in when far out.
  const { selectedPoi } = useTrailPage();
  useEffect(() => {
    if (!map || styleVersion === 0 || !selectedPoi) return;
    const poi = trail.pois.find((item) => item.id === selectedPoi.id);
    if (!poi) return;
    map.easeTo({
      center: [poi.geometry.coordinates[0], poi.geometry.coordinates[1]],
      zoom: Math.max(map.getZoom(), 14),
    });
  }, [map, styleVersion, selectedPoi, trail.pois]);

  // Fits the camera to the trail once.
  useEffect(() => {
    if (!map || styleVersion === 0 || !trail.bbox || trail.bbox.length < 4) return;
    const [west, south, east, north] = trail.bbox as [number, number, number, number];
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 16, animate: false },
    );
  }, [map, styleVersion, trail.bbox]);

  const markers = useMemo(() => {
    const { start, end } = startAndEnd(trail);
    const items: Parameters<typeof useDomMarkers>[0] = [];
    // On a loop both flags stand on the same spot: the finish then points the other way.
    const loop =
      start !== null &&
      end !== null &&
      Math.abs(start[0] - end[0]) < 2e-4 &&
      Math.abs(start[1] - end[1]) < 2e-4;
    if (end) {
      items.push({
        id: 'end',
        position: end,
        text: t('map.endShort'),
        label: t('map.end'),
        variant: 'finish',
        mirrored: loop,
      });
    }
    if (start) {
      items.push({
        id: 'start',
        position: start,
        text: t('map.startShort'),
        label: t('map.start'),
        variant: 'start',
      });
    }
    trail.pois.forEach((poi, index) => {
      items.push({
        id: `poi-${poi.id}`,
        poiId: poi.id,
        position: [poi.geometry.coordinates[0], poi.geometry.coordinates[1]],
        text: String(index + 1),
        label: t('map.poi', { number: index + 1, name: poi.name ?? t('unknown') }),
        variant: 'poi',
      });
    });
    return items;
  }, [trail, t]);
  useDomMarkers(markers);

  return null;
}

const fullscreenIcon = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const subscribeFullscreen = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};

/**
 * „Ecran complet” of the trail map (#970): puts the map itself (not the whole page) on the screen
 * and fits the trail again; Esc or the same button leaves. Hidden where the browser has no
 * Fullscreen API (e.g. Safari on iPhone). An error of the API is shown, not swallowed.
 */
function TrailFullscreenButton({ trail }: { trail: TrailDetail }) {
  // The „fullscreen” texts already exist in the map namespace (ro and en).
  const t = useTranslations('map');
  const { map, reducedMotion } = useMap();
  const [error, setError] = useState<string | null>(null);
  const supported = useSyncExternalStore(
    () => () => {},
    () => document.fullscreenEnabled === true,
    () => false,
  );
  const mapElement = map?.getContainer().parentElement ?? null;
  const active = useSyncExternalStore(
    subscribeFullscreen,
    () => mapElement !== null && document.fullscreenElement === mapElement,
    () => false,
  );

  useEffect(() => {
    if (!map) return;
    const bbox = trail.bbox;
    // The layout settles after the event: resize now and on the next frame, then fit the trail.
    const refit = () => {
      setError(null);
      map.resize();
      requestAnimationFrame(() => {
        map.resize();
        if (!bbox || bbox.length < 4) return;
        const [west, south, east, north] = bbox as [number, number, number, number];
        map.fitBounds(
          [
            [west, south],
            [east, north],
          ],
          { padding: 32, animate: !reducedMotion },
        );
      });
    };
    document.addEventListener('fullscreenchange', refit);
    return () => document.removeEventListener('fullscreenchange', refit);
  }, [map, trail.bbox, reducedMotion]);

  if (!supported || !mapElement) return null;

  const toggle = () => {
    setError(null);
    const request =
      document.fullscreenElement === mapElement
        ? document.exitFullscreen()
        : mapElement.requestFullscreen();
    request.catch((reason: unknown) => {
      const detail = reason instanceof Error && reason.message ? reason.message : null;
      const message = t('fullscreen.error');
      setError(detail ? `${message} (${detail})` : message);
    });
  };

  const label = active ? t('fullscreen.exit') : t('fullscreen.enter');
  return (
    <div className="relative">
      {error ? (
        <p
          role="alert"
          className="absolute top-0 right-full mr-2 w-60 rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={active}
        className="mt-press inline-flex size-12 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onClick={toggle}
      >
        <span aria-hidden="true" className="inline-flex">
          <svg {...fullscreenIcon}>
            <path
              d={
                active
                  ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
                  : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
              }
            />
          </svg>
        </span>
      </button>
    </div>
  );
}

/**
 * The trail map: the line in the marking colour (parts across gaps drawn apart), start/end and
 * numbered POI, with 3D on top (#604).
 */
export function TrailMap({ trail }: { trail: TrailDetail }) {
  return (
    // The map buttons in one column at the top and the attribution above the signpost, which
    // overlaps the bottom edge of the map on phones.
    <MapView
      glass
      className="h-full md:rounded-md"
      controls={
        <>
          <TrailFullscreenButton trail={trail} />
          <TerrainToggle glass />
        </>
      }
      controlsClassName="absolute top-2 right-2"
      infoClassName="absolute bottom-16 left-2 md:bottom-2"
    >
      <TrailLayers trail={trail} />
      {/* While the hazard form is open, a click puts the report's pin on the trail (#1301). */}
      <HazardMapPicker />
    </MapView>
  );
}

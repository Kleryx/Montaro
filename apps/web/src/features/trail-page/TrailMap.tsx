'use client';

import { MARKING_FILL } from '@montaro/ui';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef } from 'react';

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
  }[],
) {
  const { map, styleVersion } = useMap();
  const { activePoiId, setActivePoiId, selectPoi } = useTrailPage();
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
          elements.current.set(poiId, element);
        } else {
          element.setAttribute('role', 'img');
        }
        element.dataset.testid = `trail-marker-${item.id}`;
        element.textContent = item.text;
        element.className = `trail-marker trail-marker-${item.variant}`;
        element.style.cssText =
          'display:flex;align-items:center;justify-content:center;min-width:28px;height:28px;' +
          'padding:0 6px;border-radius:14px;border:2px solid #fff;font:600 13px sans-serif;' +
          `color:#fff;background:${SPRUCE};box-shadow:0 1px 4px rgba(23,37,30,.35);`;
        created.push(new MapMarker({ element }).setLngLat(item.position).addTo(map));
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
    for (const [id, element] of elements.current) {
      const active = id === activePoiId;
      element.style.transform = active ? 'scale(1.3)' : '';
      element.style.outline = active ? '3px solid #F2B705' : '';
      element.style.zIndex = active ? '2' : '';
    }
  }, [activePoiId, markers, map, styleVersion]);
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
    if (start) {
      items.push({
        id: 'start',
        position: start,
        text: t('map.startShort'),
        label: t('map.start'),
        variant: 'end',
      });
    }
    if (end) {
      items.push({
        id: 'end',
        position: end,
        text: t('map.endShort'),
        label: t('map.end'),
        variant: 'end',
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
      controls={<TerrainToggle glass />}
      controlsClassName="absolute top-2 right-2"
      infoClassName="absolute bottom-16 left-2 md:bottom-2"
    >
      <TrailLayers trail={trail} />
    </MapView>
  );
}

'use client';

import { MARKING_FILL } from '@montaro/ui';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import { TerrainToggle } from '@/features/map-terrain';
import { useRouter } from '@/i18n/navigation';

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
  markers: { id: string; position: Position; text: string; label: string; variant: string }[],
) {
  const { map, styleVersion } = useMap();
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    let cancelled = false;
    const created: Marker[] = [];
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      if (cancelled) return;
      for (const item of markers) {
        const element = document.createElement('div');
        element.setAttribute('role', 'img');
        element.setAttribute('aria-label', item.label);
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
    };
  }, [map, styleVersion, markers]);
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

  // Fits the camera to the trail once.
  useEffect(() => {
    if (!map || styleVersion === 0 || !trail.bbox || trail.bbox.length < 4) return;
    const [west, south, east, north] = trail.bbox as [number, number, number, number];
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 40, animate: false },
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

/** Back to the previous page, or home when the trail page was opened directly. */
function BackButton() {
  const t = useTranslations('trail-page');
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
      className="mt-press absolute top-2 left-2 inline-flex min-h-11 items-center gap-1 rounded-control bg-surface px-3 text-sm font-semibold text-text shadow-raised hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      {t('header.back')}
    </button>
  );
}

/**
 * The trail map: the line in the marking colour (parts across gaps drawn apart), start/end and
 * numbered POI, with Back and 3D on top (#604).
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
      <BackButton />
    </MapView>
  );
}

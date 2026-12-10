import { buildStyle, type MapLocale } from '@montaro/map-style';
import type { StyleSpecification } from 'maplibre-gl';

import { type MapConfigResponse, withDataVersion } from '@/features/map';
import type { TrailDetail } from '@/features/trail-page/api';

type Marking = TrailDetail['marking'];

/** Line colours by marking colour; without a known marking colour the line is dark green. */
const MARKING_COLORS: Record<string, string> = {
  red: '#DC2626',
  blue: '#2563EB',
  yellow: '#EAB308',
  other: '#7C3AED',
};
const DEFAULT_LINE_COLOR = '#17251E';

export function markingLineColor(marking: Marking | undefined): string {
  return (marking && MARKING_COLORS[marking.color]) || DEFAULT_LINE_COLOR;
}

type Position = readonly number[];

export interface CoverMarkers {
  start: [number, number] | null;
  /** The highest point of the trail; null when the line has no elevation. */
  summit: [number, number] | null;
}

/** The start and the highest point of the line. Nothing is invented: no elevation, no summit. */
export function coverMarkers(parts: readonly (readonly Position[])[]): CoverMarkers {
  let start: [number, number] | null = null;
  let summit: [number, number] | null = null;
  let best = -Infinity;
  for (const part of parts) {
    for (const c of part) {
      const lon = c[0];
      const lat = c[1];
      if (typeof lon !== 'number' || typeof lat !== 'number') continue;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (!start) start = [lon, lat];
      const ele = c[2];
      if (typeof ele === 'number' && Number.isFinite(ele) && ele > best) {
        best = ele;
        summit = [lon, lat];
      }
    }
  }
  return { start, summit };
}

const SOURCE = 'trail-cover';
const POINTS = 'trail-cover-points';

/** Our own style (shaded relief), with the trail in its marking colour, the start and the summit. */
export function coverStyle(
  config: MapConfigResponse,
  locale: MapLocale,
  trail: Pick<TrailDetail, 'marking' | 'geometry'>,
): StyleSpecification {
  const parts = trail.geometry?.coordinates ?? [];
  const { start, summit } = coverMarkers(parts);
  const base = buildStyle({
    theme: 'light',
    locale,
    config: withDataVersion(config),
  }) as StyleSpecification;
  const features: object[] = [];
  if (start) {
    features.push({
      type: 'Feature',
      properties: { kind: 'start' },
      geometry: { type: 'Point', coordinates: start },
    });
  }
  if (summit) {
    features.push({
      type: 'Feature',
      properties: { kind: 'summit' },
      geometry: { type: 'Point', coordinates: summit },
    });
  }
  return {
    ...base,
    sources: {
      ...base.sources,
      [SOURCE]: {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'MultiLineString',
            coordinates: parts.map((part) => part.map((c) => [c[0] as number, c[1] as number])),
          },
        },
      },
      [POINTS]: { type: 'geojson', data: { type: 'FeatureCollection', features } },
    } as StyleSpecification['sources'],
    layers: [
      ...base.layers,
      {
        id: `${SOURCE}-casing`,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8 },
      },
      {
        id: `${SOURCE}-line`,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': markingLineColor(trail.marking), 'line-width': 4.5 },
      },
      {
        id: `${POINTS}-start`,
        type: 'circle',
        source: POINTS,
        filter: ['==', ['get', 'kind'], 'start'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#16A34A',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
      {
        id: `${POINTS}-summit`,
        type: 'circle',
        source: POINTS,
        filter: ['==', ['get', 'kind'], 'summit'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#17251E',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
    ],
  };
}

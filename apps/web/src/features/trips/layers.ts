import type { MapLayerInput } from '@/features/map';

import type { Line } from './api';

interface MultiLineString {
  type: 'MultiLineString';
  coordinates: Line[];
}
interface Point {
  type: 'Point';
  coordinates: [number, number];
}
interface Feature<G> {
  type: 'Feature';
  properties: Record<string, string | number>;
  geometry: G;
}
interface FeatureCollection<G> {
  type: 'FeatureCollection';
  features: Feature<G>[];
}

/** Days are told apart by line style and a "Day N" label, never by colour alone. */
export const DAY_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type DayStyle = (typeof DAY_STYLES)[number];

export const TRIP_LINES_SOURCE = 'trip-days';
export const TRIP_LABELS_SOURCE = 'trip-day-labels';
export const TRIP_LAYER_GROUP = 'trips';

const LINE_COLOR = '#C2410C';
const CASING_COLOR = '#ffffff';
const LABEL_FONT = ['Noto Sans Regular'];

/** The dash pattern of each style, in line widths; `null` is a solid line. */
export const DASHES: Record<DayStyle, number[] | null> = {
  solid: null,
  dashed: [3, 2],
  dotted: [0.1, 2],
};

export function dayStyle(index: number): DayStyle {
  return DAY_STYLES[index % DAY_STYLES.length] as DayStyle;
}

export interface DayLine {
  day: number;
  parts: Line[];
}

/** One feature per day, with its style; days without a line are left out. */
export function linesData(days: DayLine[]): FeatureCollection<MultiLineString> {
  return {
    type: 'FeatureCollection',
    features: days
      .map((day, index) => ({ day, index }))
      .filter(({ day }) => day.parts.length > 0)
      .map(({ day, index }): Feature<MultiLineString> => ({
        type: 'Feature',
        properties: { day: day.day, style: dayStyle(index) },
        geometry: { type: 'MultiLineString', coordinates: day.parts },
      })),
  };
}

function middle(parts: Line[]): [number, number] | null {
  const points = parts.flat();
  const point = points[Math.floor(points.length / 2)];
  return point && point.length >= 2 ? [point[0] as number, point[1] as number] : null;
}

/** One "Day N" label per day, in the middle of its line. */
export function labelsData(
  days: DayLine[],
  label: (day: number) => string,
): FeatureCollection<Point> {
  const features: Feature<Point>[] = [];
  for (const day of days) {
    const at = middle(day.parts);
    if (!at) continue;
    features.push({
      type: 'Feature',
      properties: { day: day.day, label: label(day.day) },
      geometry: { type: 'Point', coordinates: at },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function lineLayers(): MapLayerInput[] {
  const styled = DAY_STYLES.map((style): MapLayerInput => {
    const dashes = DASHES[style];
    return {
      id: `${TRIP_LINES_SOURCE}-${style}`,
      type: 'line',
      filter: ['==', ['get', 'style'], style],
      layout: { 'line-cap': style === 'dotted' ? 'round' : 'butt', 'line-join': 'round' },
      paint: {
        'line-color': LINE_COLOR,
        'line-width': style === 'dotted' ? 6 : 4,
        ...(dashes ? { 'line-dasharray': dashes } : {}),
      },
    };
  });
  return [
    {
      id: `${TRIP_LINES_SOURCE}-casing`,
      type: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': CASING_COLOR, 'line-width': 9, 'line-opacity': 0.8 },
    },
    ...styled,
  ];
}

export function labelLayers(): MapLayerInput[] {
  return [
    {
      id: `${TRIP_LABELS_SOURCE}-text`,
      type: 'symbol',
      layout: {
        'text-field': ['get', 'label'],
        'text-font': LABEL_FONT,
        'text-size': 14,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#1F2937',
        'text-halo-color': '#ffffff',
        'text-halo-width': 2,
      },
    },
  ];
}

/** [west, south, east, north] of every day, or `null` when no day has a line. */
export function bounds(days: DayLine[]): [number, number, number, number] | null {
  const points = days.flatMap((day) => day.parts.flat());
  if (points.length === 0) return null;
  const lons = points.map((point) => point[0] as number);
  const lats = points.map((point) => point[1] as number);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

import type { LastPosition, PlanGeometry } from './schemas';

export interface Feature {
  type: 'Feature';
  properties: Record<string, never>;
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'Polygon'; coordinates: [number, number][][] }
    | PlanGeometry;
}
export interface FeatureCollection {
  type: 'FeatureCollection';
  features: Feature[];
}

const METERS_PER_DEGREE = 111_320;
const CIRCLE_STEPS = 64;

export const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

const collection = (...features: Feature[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});

/** A closed ring approximating the accuracy circle (radius in meters) around a point. */
export function accuracyCircle(position: LastPosition): FeatureCollection {
  const radius = position.accuracy_m;
  if (radius === null || !(radius > 0)) return EMPTY;
  const dLat = radius / METERS_PER_DEGREE;
  const dLon =
    radius / (METERS_PER_DEGREE * Math.max(Math.cos((position.lat * Math.PI) / 180), 0.01));
  const ring: [number, number][] = [];
  for (let step = 0; step < CIRCLE_STEPS; step += 1) {
    const angle = (2 * Math.PI * step) / CIRCLE_STEPS;
    ring.push([position.lon + dLon * Math.cos(angle), position.lat + dLat * Math.sin(angle)]);
  }
  ring.push(ring[0] as [number, number]);
  return collection({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  });
}

export function positionPoint(position: LastPosition | null): FeatureCollection {
  if (!position) return EMPTY;
  return collection({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
  });
}

export function lineFeatures(geometry: PlanGeometry | null): FeatureCollection {
  if (!geometry) return EMPTY;
  return collection({
    type: 'Feature',
    properties: {},
    geometry,
  });
}

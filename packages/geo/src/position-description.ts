import type { LatLon } from './coords';

export type DescribeLocale = 'ro' | 'en';

/** Categories used as landmarks for an emergency call. */
export const LANDMARK_CATEGORIES = [
  'peak',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'saddle',
  'place',
  'lake',
  'mountain_rescue',
] as const;

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface PositionInput extends LatLon {
  /** Horizontal accuracy in metres; informational, not used to pick landmarks. */
  accuracy_m?: number | null;
}

export interface LandmarkPoi {
  name: string | null;
  category: string;
  lon: number;
  lat: number;
  ele_m?: number | null;
}

export interface PositionReference {
  name: string;
  category: string;
  distance_m: number;
  /** Direction of the position as seen from the landmark. */
  direction: Direction;
  /** `null` when the altitude is unknown. */
  ele_m: number | null;
}

export interface PositionDescription {
  references: PositionReference[];
  /** Empty when there is no landmark; the caller shows its own "no landmarks" message. */
  text: string;
}

/** The second landmark is only used when it is at most this far (metres). */
export const SECOND_REFERENCE_MAX_M = 5000;
/** Below this distance the position is described as "near" the landmark (metres). */
export const NEAR_M = 100;

const EARTH_RADIUS_M = 6_371_008.8;
const DIRECTIONS: Direction[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const DIRECTION_NAMES: Record<DescribeLocale, Record<Direction, string>> = {
  ro: {
    N: 'nord',
    NE: 'nord-est',
    E: 'est',
    SE: 'sud-est',
    S: 'sud',
    SW: 'sud-vest',
    W: 'vest',
    NW: 'nord-vest',
  },
  en: {
    N: 'north',
    NE: 'north-east',
    E: 'east',
    SE: 'south-east',
    S: 'south',
    SW: 'south-west',
    W: 'west',
    NW: 'north-west',
  },
};

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from `from` to `to`, in degrees clockwise from north (0–360). */
export function bearingDegrees(from: LatLon, to: LatLon): number {
  const dLon = rad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(rad(to.lat));
  const x =
    Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) -
    Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** 8 sectors of 45°, centred on the compass points. */
export function directionOf(bearing: number): Direction {
  const index = Math.round((((bearing % 360) + 360) % 360) / 45) % 8;
  return DIRECTIONS[index] as Direction;
}

function formatDistance(meters: number, locale: DescribeLocale): string {
  if (meters < 1000) {
    const rounded = Math.max(NEAR_M, Math.round(meters / 10) * 10);
    return `${rounded} m`;
  }
  const km = (Math.round(meters / 100) / 10).toFixed(1);
  return `${locale === 'ro' ? km.replace('.', ',') : km} km`;
}

function sentence(reference: PositionReference, locale: DescribeLocale): string {
  const { name, distance_m: distance, ele_m: ele } = reference;
  if (distance < NEAR_M) return locale === 'ro' ? `Lângă ${name}.` : `Near ${name}.`;
  const direction = DIRECTION_NAMES[locale][reference.direction];
  const altitude = ele === null ? '' : ` (${ele} m)`;
  const how = formatDistance(distance, locale);
  return locale === 'ro'
    ? `La ${how} ${direction} de ${name}${altitude}.`
    : `${how} ${direction} of ${name}${altitude}.`;
}

/**
 * Describes a position relative to known landmarks, for a dispatcher: the nearest named landmark,
 * plus the second one when it is within 5 km. Only the given POIs are used; nothing is invented.
 */
export function describePosition(
  position: PositionInput,
  pois: readonly LandmarkPoi[],
  locale: DescribeLocale,
): PositionDescription {
  const allowed = new Set<string>(LANDMARK_CATEGORIES);
  const candidates = pois
    .filter(
      (poi): poi is LandmarkPoi & { name: string } =>
        typeof poi.name === 'string' && poi.name.trim() !== '' && allowed.has(poi.category),
    )
    .map((poi) => ({ poi, distance: distanceMeters(position, poi) }))
    .sort((a, b) => a.distance - b.distance);

  const picked = candidates.filter(
    (c, i) => i === 0 || (i === 1 && c.distance <= SECOND_REFERENCE_MAX_M),
  );
  const references = picked.slice(0, 2).map(({ poi, distance }): PositionReference => ({
    name: poi.name.trim(),
    category: poi.category,
    distance_m: Math.round(distance),
    direction: directionOf(bearingDegrees(poi, position)),
    ele_m:
      typeof poi.ele_m === 'number' && Number.isFinite(poi.ele_m) ? Math.round(poi.ele_m) : null,
  }));

  return { references, text: references.map((r) => sentence(r, locale)).join(' ') };
}

export const PROFILES = ['hiking', 'mtb', 'bicycle', 'running'] as const;
export type Profile = (typeof PROFILES)[number];

export interface RouteOptions {
  prefer_marked: boolean;
  avoid_roads: boolean;
}

/** The user sleeps at a point, so a day of the trip ends there (#1420). */
export interface Night {
  /** Planned sleep in minutes; `null` while it is not chosen (shown as unknown). */
  sleep_min: number | null;
}

export interface Waypoint {
  id: string;
  lon: number;
  lat: number;
  /** Position on the trail network, as returned by the routing service. */
  snapped?: { lon: number; lat: number };
  night?: Night;
}

/** A point as it is saved: the position, and the night when there is one. */
export type PlanPoint = Pick<Waypoint, 'lon' | 'lat' | 'night'>;

export function planPoint({ lon, lat, night }: PlanPoint): PlanPoint {
  return night ? { lon, lat, night } : { lon, lat };
}

export type PlannerStatus = 'idle' | 'loading' | 'ready' | 'error';

/** A routing failure; `index` is the 0-based waypoint of `waypoint_not_snappable` and `invalid_point`. */
export interface PlannerError {
  code: string;
  index?: number;
}

export type LineString = { type: 'LineString'; coordinates: number[][] };

export const MAX_WAYPOINTS = 50;
export const MAX_HISTORY = 100;

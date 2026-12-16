export const PROFILES = ['hiking', 'mtb', 'bicycle', 'running'] as const;
export type Profile = (typeof PROFILES)[number];

export interface RouteOptions {
  prefer_marked: boolean;
  avoid_roads: boolean;
}

export interface Waypoint {
  id: string;
  lon: number;
  lat: number;
  /** Position on the trail network, as returned by the routing service. */
  snapped?: { lon: number; lat: number };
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

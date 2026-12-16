export const PROFILES = ['hiking', 'mtb', 'bicycle', 'running'] as const;
export type Profile = (typeof PROFILES)[number];

/** What the user does on the trip (#1424), in the order of the picker. */
export const ACTIVITIES = [
  'hiking',
  'via_ferrata',
  'mtb',
  'running',
  'trekking',
  'ski_touring',
  'snowshoe',
  'nordic_walking',
  'bicycle',
  'photography',
] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** The routing profile of an activity: the ones done on foot or on skis use the paths alike. */
export function profileOf(activity: Activity): Profile {
  return (PROFILES as readonly string[]).includes(activity) ? (activity as Profile) : 'hiking';
}

/** The walking-time model does not describe these: their duration is shown as unknown. */
export const UNTIMED_ACTIVITIES: ReadonlySet<Activity> = new Set([
  'via_ferrata',
  'ski_touring',
  'snowshoe',
]);

/** A place to camp, put on the map by the user; it is not a point of the route. */
export const CAMP_KINDS = ['tent', 'refuge', 'hut'] as const;
export type CampKind = (typeof CAMP_KINDS)[number];
export interface CampPoint {
  lon: number;
  lat: number;
  kind: CampKind;
}
export interface Camp extends CampPoint {
  id: string;
}

/** A line of the packing checklist: from the catalogue of the app, or written by the user. */
export type GearEntry = { packed: boolean } & ({ key: string } | { name: string });

/** Dates are `datetime-local` values (`YYYY-MM-DDTHH:MM`, local time); empty while not chosen. */
export interface Trip {
  departure: string;
  return: string;
  notes: string;
  gear: GearEntry[];
}
export const EMPTY_TRIP: Trip = { departure: '', return: '', notes: '', gear: [] };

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

/** Everything a plan keeps, without the name: what is saved, and compared for unsaved changes. */
export interface PlanContent {
  waypoints: PlanPoint[];
  profile: Profile;
  activity: Activity;
  trip: Trip;
  camps: CampPoint[];
}

export const MAX_WAYPOINTS = 50;
export const MAX_CAMPS = 30;
export const MAX_GEAR = 100;
export const MAX_HISTORY = 100;

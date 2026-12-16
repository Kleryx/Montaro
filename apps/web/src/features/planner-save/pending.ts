import type { PlanContent } from '@/features/planner/types';

const KEY = 'montaro:planner-save:pending';

/** The plan as a comparable string: what "unsaved changes" is measured against. */
export function signatureOf({ waypoints, activity, trip, camps }: PlanContent): string {
  return JSON.stringify([
    activity,
    waypoints.map(({ lon, lat, night }) => [lon, lat, night ? night.sleep_min : 'no-night']),
    [trip.departure, trip.return, trip.notes],
    trip.gear.map((entry) => ['key' in entry ? entry.key : `+${entry.name}`, entry.packed]),
    camps.map(({ lon, lat, kind }) => [lon, lat, kind]),
  ]);
}

/** Keeps the plan of an anonymous user until they come back from signing in. */
export function storePendingRoute(route: PlanContent): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(route));
  } catch {
    /* storage unavailable: the route is lost, the user starts again */
  }
}

export function readPendingRoute(): PlanContent | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as PlanContent;
    return Array.isArray(value.waypoints) ? value : null;
  } catch {
    return null;
  }
}

export function clearPendingRoute(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** A full page load to `url` (sign-in is a separate page); a function of its own so tests can stub it. */
export function navigate(url: string): void {
  window.location.assign(url);
}

import type { PlanPoint, Profile } from '@/features/planner/types';

const KEY = 'montaro:planner-save:pending';

export interface PendingRoute {
  waypoints: PlanPoint[];
  profile: Profile;
}

/** The plan as a comparable string: what "unsaved changes" is measured against. */
export function signatureOf(
  waypoints: PlanPoint[],
  profile: Profile,
): string {
  return JSON.stringify([
    profile,
    waypoints.map(({ lon, lat, night }) => [lon, lat, night ? night.sleep_min : 'no-night']),
  ]);
}

/** Keeps the route of an anonymous user until they come back from signing in. */
export function storePendingRoute(route: PendingRoute): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(route));
  } catch {
    /* storage unavailable: the route is lost, the user starts again */
  }
}

export function readPendingRoute(): PendingRoute | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as PendingRoute;
    return Array.isArray(value.waypoints) && value.waypoints.length > 0 ? value : null;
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

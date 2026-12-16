import type { PlannerError } from './types';

type ErrorKey =
  | 'waypoint_not_snappable'
  | 'invalid_point'
  | 'no_route'
  | 'route_too_long'
  | 'unavailable'
  | 'offline'
  | 'rate_limited'
  | 'unknown';

/** The 0-based point the error is about, when it is about one. */
export function failedPoint(error: PlannerError | null): number | undefined {
  return error?.code === 'waypoint_not_snappable' || error?.code === 'invalid_point'
    ? error.index
    : undefined;
}

/** The `planner.errors.*` message of a routing error code. */
export function errorKey(error: PlannerError): ErrorKey {
  switch (error.code) {
    case 'waypoint_not_snappable':
    case 'invalid_point':
    case 'no_route':
    case 'route_too_long':
    case 'offline':
    case 'rate_limited':
      return error.code;
    case 'routing_unavailable':
    case 'provider_not_configured':
    case 'provider_unavailable':
      return 'unavailable';
    default:
      return 'unknown';
  }
}

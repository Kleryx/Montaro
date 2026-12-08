import type { PlannerError } from './types';

type ErrorKey =
  | 'waypoint_not_snappable'
  | 'no_route'
  | 'route_too_long'
  | 'unavailable'
  | 'offline'
  | 'rate_limited'
  | 'unknown';

/** The `planner.errors.*` message of a routing error code. */
export function errorKey(error: PlannerError): ErrorKey {
  switch (error.code) {
    case 'waypoint_not_snappable':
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

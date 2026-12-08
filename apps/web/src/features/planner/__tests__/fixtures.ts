import type { RouteResponse } from '../api';

/** A route response for the given points: the line goes through all of them. */
export function routeFor(points: Array<[number, number]>): RouteResponse {
  return {
    geometry: { type: 'LineString', coordinates: points.map(([lon, lat]) => [lon, lat, 1200]) },
    waypoints_snapped: points.map(([lon, lat]) => ({ lon, lat, snap_distance_m: 3 })),
    stats: {
      length_m: 4200,
      ascent_m: 310,
      descent_m: 20,
      duration_s: null,
      min_ele_m: 1200,
      max_ele_m: 1510,
    },
    legs: [],
    surfaces: [],
    sac_scale: [],
    trails_used: [],
    attribution: ['© OpenStreetMap contributors'],
  };
}

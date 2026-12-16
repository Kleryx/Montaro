/** Filters of the Explore screen and the query parameters they produce for `GET /api/v1/trails`. */

export const ACTIVITIES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
] as const;
export const MARKING_SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
export const MARKING_COLORS = ['red', 'blue', 'yellow'] as const;
export const SORTS = [
  'relevance',
  'length_asc',
  'length_desc',
  'ascent_asc',
  'ascent_desc',
  'distance',
] as const;

export type Activity = (typeof ACTIVITIES)[number];
export type Sort = (typeof SORTS)[number];

/**
 * Stops of the sliders, the same as on the web (#1354). The last stop means "no limit", so the
 * parameter is left out at the ends.
 */
export const LENGTH_STOPS_M = [
  0, 1_000, 2_000, 3_000, 5_000, 8_000, 10_000, 15_000, 20_000, 30_000, 40_000, 50_000,
] as const;
export const ASCENT_STOPS_M = [0, 100, 200, 300, 500, 750, 1_000, 1_500, 2_000, 3_000] as const;
export const DURATION_STOPS_S = [1, 2, 3, 4, 5, 6, 8, 10, 12, 24].map((hours) => hours * 3600);

export interface ExploreFilters {
  activity: Activity;
  lengthMin: number | null;
  lengthMax: number | null;
  ascentMax: number | null;
  durationMax: number | null;
  effort: number[];
  markingShape: string[];
  markingColor: string[];
  loop: boolean | null;
  hasHut: boolean;
  hasWater: boolean;
  areaId: string | null;
  areaName: string | null;
  sort: Sort;
}

export const DEFAULT_FILTERS: ExploreFilters = {
  activity: 'hiking',
  lengthMin: null,
  lengthMax: null,
  ascentMax: null,
  durationMax: null,
  effort: [],
  markingShape: [],
  markingColor: [],
  loop: null,
  hasHut: false,
  hasWater: false,
  areaId: null,
  areaName: null,
  sort: 'relevance',
};

/** Number of filters that differ from the default (the sort and the area are not counted). */
export function activeFilterCount(filters: ExploreFilters): number {
  let count = 0;
  if (filters.activity !== DEFAULT_FILTERS.activity) count += 1;
  if (filters.lengthMin !== null || filters.lengthMax !== null) count += 1;
  if (filters.ascentMax !== null) count += 1;
  if (filters.durationMax !== null) count += 1;
  if (filters.effort.length > 0) count += 1;
  if (filters.markingShape.length > 0 || filters.markingColor.length > 0) count += 1;
  if (filters.loop !== null) count += 1;
  if (filters.hasHut) count += 1;
  if (filters.hasWater) count += 1;
  return count;
}

export function toggleIn<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export interface Position {
  lon: number;
  lat: number;
}

/** Query string pairs, repeated for list parameters (`effort=1&effort=2`). */
export function trailParams(
  q: string,
  filters: ExploreFilters,
  near: Position | null,
  cursor?: string | null,
): [string, string][] {
  const params: [string, string][] = [];
  const text = q.trim();
  if (text) params.push(['q', text]);
  params.push(['activity', filters.activity]);
  if (filters.lengthMin !== null) params.push(['length_min', String(filters.lengthMin)]);
  if (filters.lengthMax !== null) params.push(['length_max', String(filters.lengthMax)]);
  if (filters.ascentMax !== null) params.push(['ascent_max', String(filters.ascentMax)]);
  if (filters.durationMax !== null) params.push(['duration_max', String(filters.durationMax)]);
  for (const effort of [...filters.effort].sort()) params.push(['effort', String(effort)]);
  for (const shape of filters.markingShape) params.push(['marking_shape', shape]);
  for (const color of filters.markingColor) params.push(['marking_color', color]);
  if (filters.areaId) params.push(['area_id', filters.areaId]);
  if (filters.loop !== null) params.push(['loop', String(filters.loop)]);
  if (filters.hasHut) params.push(['has_hut', 'true']);
  if (filters.hasWater) params.push(['has_water', 'true']);
  if (filters.sort !== 'relevance') params.push(['sort', filters.sort]);
  // `near` is sent only for the "near me" sort, so the position is not shared otherwise.
  if (filters.sort === 'distance' && near) params.push(['near', `${near.lon},${near.lat}`]);
  if (cursor) params.push(['cursor', cursor]);
  return params;
}

export function toQueryString(params: readonly [string, string][]): string {
  return params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
}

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

export interface LengthRange {
  id: string;
  min?: number;
  max?: number;
}
export interface AscentRange {
  id: string;
  max: number;
}

/** Length presets in meters. */
export const LENGTH_RANGES: readonly LengthRange[] = [
  { id: 'upTo5', max: 5000 },
  { id: 'from5to10', min: 5000, max: 10000 },
  { id: 'from10to20', min: 10000, max: 20000 },
  { id: 'from20', min: 20000 },
];

/** Maximum ascent presets in meters. */
export const ASCENT_RANGES: readonly AscentRange[] = [
  { id: 'upTo300', max: 300 },
  { id: 'upTo600', max: 600 },
  { id: 'upTo1000', max: 1000 },
];

export interface ExploreFilters {
  activity: Activity;
  length: string | null;
  ascent: string | null;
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
  length: null,
  ascent: null,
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
  if (filters.length !== null) count += 1;
  if (filters.ascent !== null) count += 1;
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
  const length = LENGTH_RANGES.find((range) => range.id === filters.length);
  if (length?.min !== undefined) params.push(['length_min', String(length.min)]);
  if (length?.max !== undefined) params.push(['length_max', String(length.max)]);
  const ascent = ASCENT_RANGES.find((range) => range.id === filters.ascent);
  if (ascent) params.push(['ascent_max', String(ascent.max)]);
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

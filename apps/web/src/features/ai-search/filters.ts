import type { AiFilters } from './api';

export type ChipField =
  | 'activity'
  | 'area_name'
  | 'length_min'
  | 'length_max'
  | 'ascent_min'
  | 'ascent_max'
  | 'duration_max'
  | 'effort'
  | 'sac_max'
  | 'marking_shape'
  | 'marking_color'
  | 'loop'
  | 'has_hut'
  | 'has_water'
  | 'sort';

export type ChipValue = number | string | boolean | number[] | string[];

export interface FilterChip {
  field: ChipField;
  value: ChipValue;
}

export const DEFAULT_ACTIVITY = 'hiking';

/** Same order as the API; the hiking activity is the default and gets no chip. */
const ORDER: ChipField[] = [
  'activity',
  'area_name',
  'length_min',
  'length_max',
  'ascent_min',
  'ascent_max',
  'duration_max',
  'effort',
  'sac_max',
  'marking_shape',
  'marking_color',
  'loop',
  'has_hut',
  'has_water',
  'sort',
];

export function chipsOf(filters: AiFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const field of ORDER) {
    const value = filters[field];
    if (value === undefined || value === null) continue;
    if (field === 'activity' && value === DEFAULT_ACTIVITY) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if ((field === 'has_hut' || field === 'has_water') && value === false) continue;
    chips.push({ field, value } as FilterChip);
  }
  return chips;
}

/** The filters without `field`; removing the area drops the resolved `area_id` as well. */
export function removeFilter(filters: AiFilters, field: ChipField): AiFilters {
  const next: AiFilters = { ...filters, [field]: undefined };
  if (field === 'area_name') next.area_id = undefined;
  if (field === 'activity') next.activity = DEFAULT_ACTIVITY;
  return next;
}

export function setFilter(filters: AiFilters, field: ChipField, value: ChipValue): AiFilters {
  return { ...filters, [field]: value };
}

/** The query string of `GET /api/v1/trails` for these filters (`area_name` is not a parameter). */
export function filtersToQuery(filters: AiFilters): string {
  const params = new URLSearchParams();
  const set = (name: string, value: unknown) => {
    if (value !== undefined && value !== null) params.set(name, String(value));
  };
  if (filters.activity && filters.activity !== DEFAULT_ACTIVITY) set('activity', filters.activity);
  set('length_min', filters.length_min);
  set('length_max', filters.length_max);
  set('ascent_min', filters.ascent_min);
  set('ascent_max', filters.ascent_max);
  set('duration_max', filters.duration_max);
  for (const effort of filters.effort ?? []) params.append('effort', String(effort));
  set('sac_max', filters.sac_max);
  for (const shape of filters.marking_shape ?? []) params.append('marking_shape', shape);
  for (const color of filters.marking_color ?? []) params.append('marking_color', color);
  set('loop', filters.loop);
  if (filters.has_hut) params.set('has_hut', 'true');
  if (filters.has_water) params.set('has_water', 'true');
  set('sort', filters.sort);
  set('area_id', filters.area_id);
  return params.toString();
}

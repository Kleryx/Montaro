import { z } from 'zod';

/** The filters of `GET /api/v1/trails`, as they live in the URL of the Explore page. */

export const ACTIVITIES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
] as const;
export const SAC_SCALES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;
export const MARKING_SHAPES = ['stripe', 'cross', 'triangle', 'dot', 'unknown'] as const;
export const MARKING_COLORS = ['red', 'blue', 'yellow', 'other', 'unknown'] as const;
export const SORTS = [
  'relevance',
  'length_asc',
  'length_desc',
  'ascent_asc',
  'ascent_desc',
  'duration_asc',
  'duration_desc',
  'popularity',
  'distance',
] as const;
export const EFFORTS = [1, 2, 3, 4] as const;

export type Activity = (typeof ACTIVITIES)[number];
export type SacScale = (typeof SAC_SCALES)[number];
export type MarkingShapeValue = (typeof MARKING_SHAPES)[number];
export type MarkingColorValue = (typeof MARKING_COLORS)[number];
export type Sort = (typeof SORTS)[number];

export const DEFAULT_ACTIVITY: Activity = 'hiking';
export const DEFAULT_SORT: Sort = 'relevance';

/** Slider ranges. A slider at its far end means "no limit": the parameter is left out. */
export const LENGTH_MAX_M = 50_000;
export const LENGTH_STEP_M = 1_000;
export const ASCENT_MAX_M = 3_000;
export const ASCENT_STEP_M = 100;
export const DURATION_MAX_S = 12 * 3600;
export const DURATION_STEP_S = 1800;

/**
 * The stops of the sliders (#1174). The scale is not linear: most trails are short, but a few
 * run for hundreds of km. The last stop is open at the end ("50+ km"): the slider there means "no
 * limit" and the parameter is left out, so there is no rigid cap and no huge scale.
 */
export const LENGTH_STOPS_M = [
  0, 1_000, 2_000, 3_000, 5_000, 8_000, 10_000, 15_000, 20_000, 30_000, 40_000, 50_000,
] as const;
export const ASCENT_STOPS_M = [0, 100, 200, 300, 500, 750, 1_000, 1_500, 2_000, 3_000] as const;
export const DURATION_STOPS_S = [
  1, 2, 3, 4, 5, 6, 8, 10, 12, 24,
].map((hours) => hours * 3600);

export interface TrailFilters {
  activity: Activity;
  lengthMin: number | null;
  lengthMax: number | null;
  ascentMin: number | null;
  ascentMax: number | null;
  durationMax: number | null;
  effort: number[];
  sacMax: SacScale | null;
  includeUnknown: boolean;
  markingShape: MarkingShapeValue[];
  markingColor: MarkingColorValue[];
  areaId: string | null;
  loop: boolean | null;
  hasHut: boolean;
  hasWater: boolean;
  family: boolean;
  dogAllowed: boolean;
  wheelchair: boolean;
  sort: Sort;
}

export const EMPTY_FILTERS: TrailFilters = {
  activity: DEFAULT_ACTIVITY,
  lengthMin: null,
  lengthMax: null,
  ascentMin: null,
  ascentMax: null,
  durationMax: null,
  effort: [],
  sacMax: null,
  includeUnknown: true,
  markingShape: [],
  markingColor: [],
  areaId: null,
  loop: null,
  hasHut: false,
  hasWater: false,
  family: false,
  dogAllowed: false,
  wheelchair: false,
  sort: DEFAULT_SORT,
};

/** Every parameter this module owns. Anything else in the URL (`bbox`, `q`, `near`...) is left alone. */
export const FILTER_PARAMS = [
  'activity',
  'length_min',
  'length_max',
  'ascent_min',
  'ascent_max',
  'duration_max',
  'effort',
  'sac_max',
  'include_unknown',
  'marking_shape',
  'marking_color',
  'area_id',
  'loop',
  'has_hut',
  'has_water',
  'family',
  'dog',
  'wheelchair',
  'sort',
  'cursor',
] as const;

const digits = z
  .string()
  .regex(/^\d{1,7}$/)
  .transform(Number);
const meters = digits;
const uuid = z.string().uuid();

function one<T>(params: URLSearchParams, name: string, schema: z.ZodType<T>): T | null {
  const raw = params.get(name);
  if (raw === null) return null;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function many<T>(params: URLSearchParams, name: string, schema: z.ZodType<T>): T[] {
  const out: T[] = [];
  for (const raw of params.getAll(name)) {
    const parsed = schema.safeParse(raw);
    if (parsed.success && !out.includes(parsed.data)) out.push(parsed.data);
  }
  return out;
}

/**
 * The filters in a URL. A value that is not valid is ignored, as if the parameter was missing:
 * a bad link never shows an error. `sort=distance` needs `near` and is ignored without it.
 */
export function parseFilters(params: URLSearchParams): TrailFilters {
  const lengthMin = one(params, 'length_min', meters);
  const lengthMax = one(params, 'length_max', meters);
  const ascentMin = one(params, 'ascent_min', meters);
  const ascentMax = one(params, 'ascent_max', meters);
  const sort = one(params, 'sort', z.enum(SORTS)) ?? DEFAULT_SORT;
  const loop = params.get('loop');
  return {
    activity: one(params, 'activity', z.enum(ACTIVITIES)) ?? DEFAULT_ACTIVITY,
    lengthMin,
    lengthMax: lengthMin !== null && lengthMax !== null && lengthMax < lengthMin ? null : lengthMax,
    ascentMin,
    ascentMax: ascentMin !== null && ascentMax !== null && ascentMax < ascentMin ? null : ascentMax,
    durationMax: one(params, 'duration_max', meters),
    effort: many(params, 'effort', digits.pipe(z.number().min(1).max(4))).sort(),
    sacMax: one(params, 'sac_max', z.enum(SAC_SCALES)),
    includeUnknown: params.get('include_unknown') !== 'false',
    markingShape: many(params, 'marking_shape', z.enum(MARKING_SHAPES)),
    markingColor: many(params, 'marking_color', z.enum(MARKING_COLORS)),
    areaId: one(params, 'area_id', uuid),
    loop: loop === 'true' ? true : loop === 'false' ? false : null,
    hasHut: params.get('has_hut') === 'true',
    hasWater: params.get('has_water') === 'true',
    family: params.get('family') === 'true',
    dogAllowed: params.get('dog') === 'allowed',
    wheelchair: params.get('wheelchair') === 'true',
    sort: sort === 'distance' && !hasNear(params) ? DEFAULT_SORT : sort,
  };
}

export function hasNear(params: URLSearchParams): boolean {
  return one(params, 'near', z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)) !== null;
}

/**
 * `base` with the filter parameters replaced by `filters`; other parameters are kept. Values equal
 * to the default are left out, so a clean URL stays clean. The page cursor is dropped, since the
 * list changes.
 */
export function applyFilters(base: URLSearchParams, filters: TrailFilters): URLSearchParams {
  const next = new URLSearchParams(base);
  for (const name of FILTER_PARAMS) next.delete(name);
  const set = (name: string, value: number | string | null) => {
    if (value !== null) next.set(name, String(value));
  };
  if (filters.activity !== DEFAULT_ACTIVITY) next.set('activity', filters.activity);
  set('length_min', filters.lengthMin);
  set('length_max', filters.lengthMax);
  set('ascent_min', filters.ascentMin);
  set('ascent_max', filters.ascentMax);
  set('duration_max', filters.durationMax);
  for (const effort of [...filters.effort].sort()) next.append('effort', String(effort));
  set('sac_max', filters.sacMax);
  if (!filters.includeUnknown) next.set('include_unknown', 'false');
  for (const shape of filters.markingShape) next.append('marking_shape', shape);
  for (const color of filters.markingColor) next.append('marking_color', color);
  set('area_id', filters.areaId);
  if (filters.loop !== null) next.set('loop', String(filters.loop));
  if (filters.hasHut) next.set('has_hut', 'true');
  if (filters.hasWater) next.set('has_water', 'true');
  if (filters.family) next.set('family', 'true');
  if (filters.dogAllowed) next.set('dog', 'allowed');
  if (filters.wheelchair) next.set('wheelchair', 'true');
  if (filters.sort !== DEFAULT_SORT) next.set('sort', filters.sort);
  return next;
}

/**
 * How many filters are active. Each group counts once (length, ascent, duration, effort, technical
 * difficulty, marking shape, marking colour, area, loop, hut, water, family, dog, wheelchair, activity); sorting is not a
 * filter and is not counted.
 */
export function countActive(filters: TrailFilters): number {
  const flags = [
    filters.activity !== DEFAULT_ACTIVITY,
    filters.lengthMin !== null || filters.lengthMax !== null,
    filters.ascentMin !== null || filters.ascentMax !== null,
    filters.durationMax !== null,
    filters.effort.length > 0,
    filters.sacMax !== null || !filters.includeUnknown,
    filters.markingShape.length > 0,
    filters.markingColor.length > 0,
    filters.areaId !== null,
    filters.loop !== null,
    filters.hasHut,
    filters.hasWater,
    filters.family,
    filters.dogAllowed,
    filters.wheelchair,
  ];
  return flags.filter(Boolean).length;
}

import { z } from 'zod';

import { API_URL, ApiError, apiFetch, readCookie } from '@/lib/api';

/** Activity types and visibilities from the activities contract (#139). */
export const ACTIVITY_TYPES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
  'other',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const VISIBILITIES = ['private', 'link', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const MAX_NAME = 120;
export const MAX_NOTES = 5000;
/** Pages read for the list and its totals; past this the totals say they are partial. */
export const PAGE_LIMIT = 100;
export const MAX_PAGES = 50;

const nullableNumber = z.number().nullable();

export const summarySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(ACTIVITY_TYPES),
  started_at: z.string(),
  distance_m: nullableNumber,
  moving_time_s: nullableNumber,
  elapsed_time_s: nullableNumber,
  ascent_m: nullableNumber,
  descent_m: nullableNumber,
  max_ele_m: nullableNumber,
  visibility: z.enum(VISIBILITIES),
  source: z.string(),
});
export type ActivitySummary = z.infer<typeof summarySchema>;

export const activitySchema = summarySchema.extend({
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(z.array(z.number())),
  }),
  profile: z.object({
    distances_m: z.array(z.number()),
    elevations_m: z.array(z.number().nullable()),
  }),
  splits: z.array(
    z.object({ km: z.number(), duration_s: nullableNumber, ascent_m: nullableNumber }),
  ),
  trail: z.object({ slug: z.string(), name: z.string() }).nullable(),
  elevation_source: z.enum(['dem', 'gps']),
  notes: z.string().nullable(),
});
export type Activity = z.infer<typeof activitySchema>;

const pageSchema = z.object({
  items: z.array(summarySchema),
  next_cursor: z.string().nullable(),
});

export interface ActivityFilters {
  year: number | null;
  type: ActivityType | null;
}

export interface ActivityList {
  items: ActivitySummary[];
  /** `true` when more activities exist than were read: the totals are then partial. */
  truncated: boolean;
}

export const activitiesKey = (filters: ActivityFilters) => ['activities', 'list', filters] as const;
export const activityKey = (id: string) => ['activities', 'detail', id] as const;

/** Every activity matching the filters, page by page, so the totals cover the whole period. */
export async function fetchActivities(
  filters: ActivityFilters,
  signal?: AbortSignal,
): Promise<ActivityList> {
  const items: ActivitySummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    if (cursor) params.set('cursor', cursor);
    if (filters.year !== null) params.set('year', String(filters.year));
    if (filters.type !== null) params.set('type', filters.type);
    const result = await apiFetch(`/api/v1/activities?${params.toString()}`, {
      schema: pageSchema,
      signal,
    });
    items.push(...result.items);
    cursor = result.next_cursor;
    if (!cursor) return { items, truncated: false };
  }
  return { items, truncated: true };
}

export function fetchActivity(id: string, signal?: AbortSignal): Promise<Activity> {
  return apiFetch(`/api/v1/activities/${encodeURIComponent(id)}`, {
    schema: activitySchema,
    signal,
  });
}

export interface ActivityPatch {
  name?: string;
  type?: ActivityType;
  visibility?: Visibility;
  notes?: string;
}

export function updateActivity(id: string, patch: ActivityPatch): Promise<Activity> {
  return apiFetch(`/api/v1/activities/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
    schema: activitySchema,
  });
}

export async function deleteActivity(id: string): Promise<void> {
  await apiFetch(`/api/v1/activities/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.unknown(),
  });
}

const errorEnvelope = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

/** `POST /api/v1/activities/import` (#169): the server reads the GPX, FIT or TCX file. */
export async function importActivity(file: File): Promise<Activity> {
  const form = new FormData();
  form.append('file', file);
  const headers: Record<string, string> = { Accept: 'application/json' };
  const csrf = readCookie('montaro_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;

  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/activities/import`, {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  let payload: unknown = undefined;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    /* not JSON: handled below */
  }
  if (!response.ok) {
    const envelope = errorEnvelope.safeParse(payload);
    if (envelope.success) {
      const { code, message, details } = envelope.data.error;
      throw new ApiError(code, response.status, message, details ?? {});
    }
    // A proxy can refuse a large upload before the API answers.
    if (response.status === 413) throw new ApiError('file_too_large', 413, 'File too large.');
    throw new ApiError('http_error', response.status, `Request failed (${response.status}).`);
  }
  const parsed = activitySchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError('invalid_response', response.status, 'Unexpected response from the API.');
  }
  return parsed.data;
}

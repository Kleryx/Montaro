import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { fetchPlansPage, planSummarySchema } from '@/features/planner-save/api';
import { fetchSavedPage } from '@/features/saved-trails/api';
import { API_URL, ApiError, apiFetch } from '@/lib/api';

export const MAX_DAYS = 30;
export const MAX_NAME = 120;
export const MAX_NOTES = 1000;
/** Overnight places are searched this far around the end of a day. */
export const OVERNIGHT_RADIUS_M = 2000;
/** The only places offered for a night: huts, shelters and camp sites. */
export const OVERNIGHT_CATEGORIES = [
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'camp_site',
] as const;
/** Saved plans and trails read for the day picker: at most this many pages of each. */
const PICKER_PAGES = 5;

export const tripsKey = ['trips'] as const;
export const tripKey = (id: string) => ['trips', id] as const;

/** `null` means "unknown"; it is never shown as 0. */
const statsSchema = z.object({
  length_m: z.number().nullable(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  duration_s: z.number().nullable(),
});
export type TripStats = z.infer<typeof statsSchema>;

const overnightSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  category: z.string(),
});
export type Overnight = z.infer<typeof overnightSchema>;

const daySchema = z.object({
  day_number: z.number(),
  plan: planSummarySchema.nullable(),
  trail: trailSummarySchema.nullable(),
  overnight_poi: overnightSchema.nullable(),
  stats: statsSchema.nullable(),
  notes: z.string().nullable(),
});
export type TripDay = z.infer<typeof daySchema>;

const warningSchema = z.object({
  code: z.string(),
  day_number: z.number(),
  gap_m: z.number(),
});
export type TripWarning = z.infer<typeof warningSchema>;

/** `Trip` of `/api/v1/trips` (contract in #156). */
export const tripSchema = z.object({
  id: z.string(),
  name: z.string(),
  start_date: z.string().nullable(),
  days: z.array(daySchema),
  totals: statsSchema,
  warnings: z.array(warningSchema),
});
export type Trip = z.infer<typeof tripSchema>;

const tripPageSchema = z.object({
  items: z.array(tripSchema),
  next_cursor: z.string().nullable(),
});
export type TripPage = z.infer<typeof tripPageSchema>;

export interface DayInput {
  day_number: number;
  plan_id: string | null;
  trail_id: string | null;
  overnight_poi_id: string | null;
  notes: string | null;
}

export interface TripInput {
  name: string;
  start_date: string | null;
  days: DayInput[];
}

export function fetchTripsPage(cursor: string | null, signal?: AbortSignal): Promise<TripPage> {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/trips?${params.toString()}`, { schema: tripPageSchema, signal });
}

export const fetchTrip = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/trips/${encodeURIComponent(id)}`, { schema: tripSchema, signal });

export const createTrip = (body: TripInput) =>
  apiFetch('/api/v1/trips', { method: 'POST', body, schema: tripSchema });

export const updateTrip = (id: string, body: TripInput) =>
  apiFetch(`/api/v1/trips/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: tripSchema,
  });

/** Something a day can be made of: one of the user's plans or saved trails. */
export interface DayItem {
  kind: 'plan' | 'trail';
  id: string;
  name: string;
  /** Trails are read by slug for their line. */
  slug: string | null;
}

/** The user's plans and saved trails, for the day picker; searched in the browser. */
export async function fetchDayItems(signal?: AbortSignal): Promise<DayItem[]> {
  const items: DayItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < PICKER_PAGES; page += 1) {
    const plans = await fetchPlansPage(cursor, signal);
    for (const plan of plans.items) {
      items.push({ kind: 'plan', id: plan.id, name: plan.name, slug: null });
    }
    cursor = plans.next_cursor;
    if (!cursor) break;
  }
  cursor = null;
  for (let page = 0; page < PICKER_PAGES; page += 1) {
    const saved = await fetchSavedPage(cursor, signal);
    for (const { trail } of saved.items) {
      items.push({ kind: 'trail', id: trail.id, name: trail.name, slug: trail.slug });
    }
    cursor = saved.next_cursor;
    if (!cursor) break;
  }
  return items;
}

export type Line = number[][];

const lineGeometrySchema = z
  .object({
    geometry: z
      .union([
        z.object({ type: z.literal('LineString'), coordinates: z.array(z.array(z.number())) }),
        z.object({
          type: z.literal('MultiLineString'),
          coordinates: z.array(z.array(z.array(z.number()))),
        }),
      ])
      .nullable()
      .optional(),
  })
  .loose();

/** The line of a day as parts of [lon, lat]; empty when the plan or trail has none. */
export async function fetchDayLine(item: DayItem, signal?: AbortSignal): Promise<Line[]> {
  const path =
    item.kind === 'plan'
      ? `/api/v1/plans/${encodeURIComponent(item.id)}`
      : `/api/v1/trails/${encodeURIComponent(item.slug ?? item.id)}`;
  const { geometry } = await apiFetch(path, { schema: lineGeometrySchema, signal });
  if (!geometry) return [];
  const parts = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  return parts.filter((part) => part.length > 0);
}

/** The last point of a day, where its night is spent. */
export function lineEnd(parts: Line[]): [number, number] | null {
  const last = parts.at(-1)?.at(-1);
  if (!last || last.length < 2) return null;
  return [last[0] as number, last[1] as number];
}

const nearbySchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      name: z.string().nullable(),
      distance_m: z.number(),
    }),
  ),
});
export type NearbyPlace = z.infer<typeof nearbySchema>['items'][number];

/** Huts, shelters and camp sites within 2000 m of a point. */
export function fetchOvernightPlaces(
  [lon, lat]: [number, number],
  signal?: AbortSignal,
): Promise<NearbyPlace[]> {
  const params = new URLSearchParams({
    lon: String(lon),
    lat: String(lat),
    radius_m: String(OVERNIGHT_RADIUS_M),
    categories: OVERNIGHT_CATEGORIES.join(','),
    limit: '50',
  });
  return apiFetch(`/api/v1/pois/nearby?${params.toString()}`, {
    schema: nearbySchema,
    signal,
  }).then(
    // The API is asked for these categories only; anything else is still never offered.
    ({ items }) =>
      items.filter((item) => (OVERNIGHT_CATEGORIES as readonly string[]).includes(item.category)),
  );
}

/** Downloads the GPX of a trip (one `<trk>` per day); failures become `ApiError`. */
export async function downloadTripGpx(id: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/trips/${encodeURIComponent(id)}/gpx`, {
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* not JSON: keep the generic error */
    }
    throw new ApiError(code, response.status, message);
  }
  return response.blob();
}

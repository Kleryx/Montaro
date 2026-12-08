import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

export const MAX_TEXT = 1000;
export const MAX_CONDITIONS = 6;
/** The tour may be at most this many days old when it is reported. */
export const MAX_AGE_DAYS = 30;

export const CONDITIONS = [
  'good',
  'snow',
  'ice',
  'mud',
  'fallen_trees',
  'damaged_marking',
  'water_source_dry',
  'water_source_ok',
  'high_water',
  'rockfall',
  'closed',
] as const;
export type Condition = (typeof CONDITIONS)[number];

export const FRESHNESS = ['recent', 'older', 'old'] as const;
export type Freshness = (typeof FRESHNESS)[number];

export const reportSchema = z.object({
  id: z.string(),
  author: z.object({ id: z.string(), display_name: z.string() }),
  hiked_on: z.string(),
  conditions: z.array(z.enum(CONDITIONS)),
  text: z.string().nullable().optional(),
  photos_count: z.number().int().min(0),
  freshness: z.enum(FRESHNESS),
  created_at: z.string(),
});
export type TrailReport = z.infer<typeof reportSchema>;

/** `GET /api/v1/trails/{slug}/reports`: newest tour first. */
export const reportsPageSchema = z.object({
  items: z.array(reportSchema),
  next_cursor: z.string().nullable(),
});
export type ReportsPage = z.infer<typeof reportsPageSchema>;

export interface ReportInput {
  hiked_on: string;
  conditions: Condition[];
  text: string;
}

export const reportsKey = (slug: string) => ['trail-reports', slug] as const;

export function fetchReports(
  slug: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ReportsPage> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/reports${query ? `?${query}` : ''}`, {
    schema: reportsPageSchema,
    signal,
  });
}

export function createReport(slug: string, input: ReportInput): Promise<TrailReport> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/reports`, {
    method: 'POST',
    body: input,
    schema: reportSchema,
  });
}

const KNOWN_ERRORS = new Set([
  'email_not_verified',
  'rate_limited',
  'validation_error',
  'not_found',
  'trail_retired',
  'network_error',
  'csrf_failed',
]);

/** Key under `trail-reports.errors` for an API failure; unknown failures become `generic`. */
export function reportErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (error.status === 401) return 'unauthorized';
  if (KNOWN_ERRORS.has(error.code)) return error.code;
  return 'generic';
}

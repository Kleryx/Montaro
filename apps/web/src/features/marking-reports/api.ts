import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MARKING_KINDS = ['missing', 'damaged', 'confusing', 'painted_over', 'other'] as const;
export type MarkingKind = (typeof MARKING_KINDS)[number];

export const MAX_TEXT = 500;
/** The API refuses days older than this. */
export const MAX_AGE_DAYS = 365;

const pointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
});

/** A marking report as `POST /api/v1/marking-reports` returns it: never with the author. */
export const markingReportSchema = z.object({
  id: z.string(),
  trail_id: z.string().nullable(),
  geometry: pointSchema,
  kind: z.enum(MARKING_KINDS),
  text: z.string().nullable(),
  observed_on: z.string(),
  photos_count: z.number().int(),
  created_at: z.string(),
});
export type MarkingReport = z.infer<typeof markingReportSchema>;

export interface MarkingReportInput {
  trail_id: string | null;
  geometry: { type: 'Point'; coordinates: [number, number] };
  kind: MarkingKind;
  text: string | null;
  observed_on: string;
}

export function createMarkingReport(input: MarkingReportInput): Promise<MarkingReport> {
  return apiFetch('/api/v1/marking-reports', {
    method: 'POST',
    body: input,
    schema: markingReportSchema,
  });
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `YYYY-MM-DD` in local time, the value format of `<input type="date">`. */
export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** True for a day that is not in the future and not older than a year. */
export function isObservedOnValid(value: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const today = toDateInput(now);
  const oldest = new Date(now);
  oldest.setDate(oldest.getDate() - MAX_AGE_DAYS);
  return value <= today && value >= toDateInput(oldest);
}

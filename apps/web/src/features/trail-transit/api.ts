import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const arrivalSchema = z.object({
  train_number: z.string(),
  category: z.string().nullable(),
  operator: z.string(),
  time: z.string(),
  from: z.string().nullable(),
});
const departureSchema = z.object({
  train_number: z.string(),
  category: z.string().nullable(),
  operator: z.string(),
  time: z.string(),
  to: z.string().nullable(),
});
export type Arrival = z.infer<typeof arrivalSchema>;
export type Departure = z.infer<typeof departureSchema>;

const stationLinkSchema = z.object({
  station: z.object({ id: z.string(), name: z.string(), lon: z.number(), lat: z.number() }),
  end_kind: z.enum(['start', 'end']),
  distance_m: z.number(),
  arrivals: z.array(arrivalSchema),
  departures: z.array(departureSchema),
});
export type StationLink = z.infer<typeof stationLinkSchema>;

/** `GET /api/v1/trails/{slug}/transit?date=YYYY-MM-DD`; `data` is null without a timetable. */
export const transitSchema = z.object({
  stations: z.array(stationLinkSchema),
  data: z
    .object({ source: z.string(), valid_from: z.string(), valid_until: z.string() })
    .nullable(),
});
export type TrailTransit = z.infer<typeof transitSchema>;

export function transitKey(slug: string, date: string) {
  return ['trail-transit', slug, date] as const;
}

export function fetchTransit(slug: string, date: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ date });
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/transit?${params.toString()}`, {
    schema: transitSchema,
    signal,
  });
}

const TIME_ZONE = 'Europe/Bucharest';

/** The next `count` days from today (Romania time), as `YYYY-MM-DD`. */
export function upcomingDays(count: number, now: Date = new Date()): string[] {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const start = new Date(`${today}T12:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10),
  );
}

import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const EVENT_KINDS = ['march', 'tour', 'meetup', 'cleanup', 'other'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const MAX = { title: 120, place: 120, organizer: 120, url: 500, description: 1000, note: 500 };

const pointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
});

export const eventSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(EVENT_KINDS),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  place_name: z.string(),
  geometry: pointSchema,
  organizer_name: z.string(),
  official_url: z.string(),
  description: z.string().nullable(),
});
export type MountainEvent = z.infer<typeof eventSchema>;

export const adminEventSchema = eventSchema.extend({
  status: z.enum(EVENT_STATUSES),
  note: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type AdminEvent = z.infer<typeof adminEventSchema>;

const submittedSchema = eventSchema.extend({
  status: z.enum(EVENT_STATUSES),
  created_at: z.string(),
});

export interface EventInput {
  title: string;
  kind: EventKind;
  starts_on: string;
  ends_on: string | null;
  place_name: string;
  geometry: { type: 'Point'; coordinates: [number, number] };
  organizer_name: string;
  official_url: string;
  description: string | null;
}

export const eventsKey = (kind: EventKind | 'all') => ['events', kind] as const;
export const adminEventsKey = (status: EventStatus) => ['admin', 'events', status] as const;

export function listEvents(kind: EventKind | 'all', signal?: AbortSignal) {
  const query = kind === 'all' ? '' : `?kind=${kind}`;
  return apiFetch(`/api/v1/events${query}`, {
    schema: z.object({ items: z.array(eventSchema) }),
    signal,
  });
}

export function proposeEvent(input: EventInput) {
  return apiFetch('/api/v1/events', { method: 'POST', body: input, schema: submittedSchema });
}

export function listAdminEvents(status: EventStatus, signal?: AbortSignal) {
  return apiFetch(`/api/v1/admin/events?status=${status}`, {
    schema: z.object({ items: z.array(adminEventSchema) }),
    signal,
  });
}

export function updateAdminEvent(id: string, input: { status: EventStatus; note: string | null }) {
  return apiFetch(`/api/v1/admin/events/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
    schema: adminEventSchema,
  });
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `YYYY-MM-DD` in local time, the value format of `<input type="date">`. */
export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Only http(s) links are accepted (and rendered as links). */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

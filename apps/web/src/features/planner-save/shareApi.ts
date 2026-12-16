import { z } from 'zod';

import { ACTIVITIES, PROFILES } from '@/features/planner/types';
import { apiFetch } from '@/lib/api';

import { planSummarySchema } from './api';

export const sharesKey = (planId: string) => ['plan-shares', planId] as const;
export const receivedKey = ['plans-received'] as const;

export const LINK_DAYS = [1, 7, 30] as const;

const personSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});
export type Person = z.infer<typeof personSchema>;

const linkSchema = z.object({
  active: z.boolean(),
  /** Only in the answer that starts the link; the server cannot show it again. */
  url: z.string().nullable(),
  expires_at: z.string().nullable(),
});
export type ShareLink = z.infer<typeof linkSchema>;

const sharedWithSchema = z.object({ people: z.array(personSchema), link: linkSchema });
const peopleSchema = z.object({ items: z.array(personSchema) });
const receivedSchema = z.object({
  items: z.array(
    z.object({
      plan: planSummarySchema,
      from_user: personSchema.nullable(),
      shared_at: z.string(),
    }),
  ),
});
export type ReceivedPlan = z.infer<typeof receivedSchema>['items'][number];

const publicPlanSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  profile: z.enum(PROFILES),
  activity: z.enum(ACTIVITIES).nullish(),
  stats: planSummarySchema.shape.stats,
  waypoints: z.array(z.object({ lon: z.number(), lat: z.number() })),
  geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(z.array(z.number())) }),
  created_at: z.string(),
  updated_at: z.string(),
  expires_at: z.string(),
});
export type PublicPlan = z.infer<typeof publicPlanSchema>;

const base = (id: string) => `/api/v1/plans/${encodeURIComponent(id)}`;

export const fetchShares = (id: string, signal?: AbortSignal) =>
  apiFetch(`${base(id)}/shares`, { schema: sharedWithSchema, signal });

export const searchPeople = (query: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/plans/people?q=${encodeURIComponent(query)}`, {
    schema: peopleSchema,
    signal,
  });

export const sharePlan = (id: string, recipientId: string) =>
  apiFetch(`${base(id)}/shares`, {
    method: 'POST',
    body: { recipient_id: recipientId },
    schema: sharedWithSchema,
  });

export const unsharePlan = (id: string, recipientId: string) =>
  apiFetch(`${base(id)}/shares/${encodeURIComponent(recipientId)}`, {
    method: 'DELETE',
    schema: z.unknown(),
  });

export const startLink = (id: string, days: number) =>
  apiFetch(`${base(id)}/link`, {
    method: 'POST',
    body: { expires_in_days: days },
    schema: linkSchema,
  });

export const stopLink = (id: string) =>
  apiFetch(`${base(id)}/link`, { method: 'DELETE', schema: z.unknown() });

export const fetchReceived = (signal?: AbortSignal) =>
  apiFetch('/api/v1/plans/received', { schema: receivedSchema, signal });

export const leavePlan = (id: string) =>
  apiFetch(`/api/v1/plans/received/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.unknown(),
  });

export const fetchPublicPlan = (token: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/public/plans/${encodeURIComponent(token)}`, {
    schema: publicPlanSchema,
    signal,
  });

/** The trip-plan endpoints of the API (`/api/v1/trip-plans`). Plans are created on the web, never here. */
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const TRIP_PLANS_PATH = '/api/v1/trip-plans';
/** Matches the server rule: the return time is at most 7 days after the start. */
export const MAX_TRIP_DAYS = 7;
export const REMINDER_LEAD_MS = 15 * 60 * 1000;
export const EXTEND_HOURS = [1, 2] as const;

export const STATUSES = [
  'pending_contact_confirmation',
  'active',
  'contact_declined',
  'completed',
  'cancelled',
  'overdue_notified',
] as const;
export type TripPlanStatus = (typeof STATUSES)[number];

const planSchema = z.object({
  id: z.string(),
  status: z.enum(STATUSES),
  plan_id: z.string().nullable().optional(),
  trail_id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  start_at: z.string(),
  expected_return_at: z.string(),
  contact: z.object({ name: z.string(), email: z.string().optional() }).nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type TripPlan = z.infer<typeof planSchema>;

const listSchema = z
  .union([z.array(planSchema), z.object({ items: z.array(planSchema) })])
  .transform((value) => (Array.isArray(value) ? value : value.items));

const emptySchema = z.unknown();

export function fetchTripPlans(): Promise<TripPlan[]> {
  return apiFetch(TRIP_PLANS_PATH, { schema: listSchema });
}

export const checkInPath = (id: string): string =>
  `${TRIP_PLANS_PATH}/${encodeURIComponent(id)}/check-in`;
export const extendPath = (id: string): string =>
  `${TRIP_PLANS_PATH}/${encodeURIComponent(id)}/extend`;
export const cancelPath = (id: string): string =>
  `${TRIP_PLANS_PATH}/${encodeURIComponent(id)}/cancel`;

export async function sendAction(
  path: string,
  body?: Record<string, unknown>,
): Promise<void> {
  await apiFetch(path, { method: 'POST', body, schema: emptySchema });
}

/** Plans the user can still act on: the contact accepted (or has not answered yet) and the trip is open. */
export function isOpen(plan: TripPlan): boolean {
  return plan.status === 'active' || plan.status === 'overdue_notified';
}

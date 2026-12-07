import { z } from 'zod';

export const STATUSES = [
  'pending_contact_confirmation',
  'active',
  'contact_declined',
  'completed',
  'cancelled',
  'overdue_notified',
] as const;
export type TripStatus = (typeof STATUSES)[number];

export const tripPlanSchema = z.object({
  id: z.string(),
  status: z.enum(STATUSES),
  plan_id: z.string().nullable().optional(),
  trail_id: z.string().nullable().optional(),
  /** Name of the trail or plan, when the API provides it. */
  title: z.string().nullable().optional(),
  start_at: z.string(),
  expected_return_at: z.string(),
  contact: z.object({ name: z.string(), email: z.string() }),
  notes: z.string().nullable().optional(),
});
export type TripPlan = z.infer<typeof tripPlanSchema>;

export const tripPlanListSchema = z.object({ items: z.array(tripPlanSchema) });
export const createdSchema = z.object({ id: z.string(), status: z.enum(STATUSES) });
export const statusSchema = z.object({ status: z.enum(STATUSES) }).passthrough();
export const emptySchema = z.unknown();

export const trailHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export const searchSchema = z.object({ items: z.array(trailHitSchema) });
export type TrailHit = z.infer<typeof trailHitSchema>;

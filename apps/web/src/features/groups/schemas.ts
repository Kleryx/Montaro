import { z } from 'zod';

import { planBadgeSchema } from '@/features/billing/SupporterBadge';

export const ROLES = ['organizer', 'guide', 'member'] as const;
export const RSVPS = ['going', 'maybe', 'not_going'] as const;
export type Rsvp = (typeof RSVPS)[number];

export const MAX_MEMBERS = 50;
export const MAX_CHECKPOINTS = 20;

export const meetingPointSchema = z.object({
  lon: z.number(),
  lat: z.number(),
  label: z.string().nullable().optional(),
});
export type MeetingPoint = z.infer<typeof meetingPointSchema>;

const lineSchema = z
  .object({ type: z.literal('LineString'), coordinates: z.array(z.array(z.number())) })
  .nullable()
  .optional();

/** The plan or trail of a group; `geometry` is drawn on the map when the API sends it. */
export const summarySchema = z
  .object({
    id: z.string(),
    name: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    slug: z.string().nullable().optional(),
    geometry: lineSchema,
  })
  .passthrough();
export type Summary = z.infer<typeof summarySchema>;

export const memberSchema = z.object({
  user_id: z.string(),
  display_name: z.string(),
  badge: planBadgeSchema.nullable().optional(),
  role: z.enum(ROLES),
  rsvp: z.enum(RSVPS).nullable().optional(),
});
export type Member = z.infer<typeof memberSchema>;

export const checkpointSchema = z.object({
  id: z.string(),
  name: z.string(),
  lon: z.number(),
  lat: z.number(),
  order: z.number(),
});
export type Checkpoint = z.infer<typeof checkpointSchema>;

export const rollCallSchema = z.object({
  id: z.string().optional(),
  checkpoint_id: z.string(),
  taken_at: z.string(),
  present_user_ids: z.array(z.string()),
  absent_user_ids: z.array(z.string()),
});
export type RollCall = z.infer<typeof rollCallSchema>;

export const groupSchema = z.object({
  id: z.string(),
  name: z.string(),
  start_at: z.string(),
  meeting_point: meetingPointSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  plan: summarySchema.nullable().optional(),
  trail: summarySchema.nullable().optional(),
  members: z.array(memberSchema),
  checkpoints: z.array(checkpointSchema),
  /** Roll-call history, when the API includes it. */
  roll_calls: z.array(rollCallSchema).optional(),
});
export type Group = z.infer<typeof groupSchema>;

export const groupListSchema = z.object({ items: z.array(groupSchema) });
export const inviteSchema = z.object({ invite_url: z.string(), expires_at: z.string() });
export const emptySchema = z.unknown();

export const trailHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export const searchSchema = z.object({ items: z.array(trailHitSchema) });

export function summaryName(summary: Summary | null | undefined): string | null {
  return summary?.name ?? summary?.title ?? null;
}

import { z } from 'zod';

export const MAX_MEMBERS = 50;
export const MAX_CHECKPOINTS = 20;
export const MAX_NAME_LENGTH = 80;
export const MAX_NOTES_LENGTH = 2000;

export const memberSchema = z.object({
  user_id: z.string(),
  display_name: z.string(),
  role: z.enum(['organizer', 'guide', 'member']),
  rsvp: z.enum(['going', 'maybe', 'not_going']).nullable().optional(),
});
export type Member = z.infer<typeof memberSchema>;
export type Rsvp = 'going' | 'maybe' | 'not_going';

export const checkpointSchema = z.object({
  id: z.string(),
  name: z.string(),
  lon: z.number(),
  lat: z.number(),
  order: z.number(),
});
export type Checkpoint = z.infer<typeof checkpointSchema>;

const meetingPointSchema = z.object({
  lon: z.number(),
  lat: z.number(),
  label: z.string().nullable().optional(),
});

/** Only the fields the app shows; a missing title stays `null` ("unknown"), never invented. */
const summarySchema = z
  .object({ id: z.string(), title: z.string().nullable().optional(), name: z.string().nullable().optional() })
  .passthrough();

export const groupSchema = z.object({
  id: z.string(),
  name: z.string(),
  start_at: z.string().nullable().optional(),
  meeting_point: meetingPointSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  plan: summarySchema.nullable().optional(),
  trail: summarySchema.nullable().optional(),
  members: z.array(memberSchema),
  checkpoints: z.array(checkpointSchema),
});
export type Group = z.infer<typeof groupSchema>;

export const groupListSchema = z.object({ items: z.array(groupSchema) });

export const inviteSchema = z.object({ invite_url: z.string(), expires_at: z.string() });
export type Invite = z.infer<typeof inviteSchema>;

export interface CreateGroupInput {
  name: string;
  plan_id: string | null;
  trail_id: string | null;
  start_at: string;
  meeting_point: { lon: number; lat: number; label: string } | null;
  notes: string;
}

/** One saved roll call, kept on the device next to the group. */
export interface RollCallRecord {
  checkpointId: string;
  takenAt: string;
  presentUserIds: string[];
  absentUserIds: string[];
}

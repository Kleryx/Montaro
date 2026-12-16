import { z } from 'zod';

import { authorSchema, postPhotoSchema } from '../schemas';

export const TOUR_LEVELS = ['easy', 'moderate', 'demanding'] as const;
export type TourLevel = (typeof TOUR_LEVELS)[number];
export const MAX_TOUR_TEXT = 1000;
export const MAX_MEETING_PLACE = 200;
export const MAX_REQUEST_MESSAGE = 300;
export const MAX_NOTE_TEXT = 1000;
export const MAX_ENTRY_PHOTOS = 4;
export const MAX_SPOTS = 9;

const requestStatus = z.enum(['pending', 'accepted', 'declined', 'withdrawn']);

export const tourSchema = z.object({
  id: z.string(),
  author: authorSchema,
  trail: z.object({ id: z.string(), name: z.string().nullable(), slug: z.string().nullable() }),
  county_id: z.string().nullable(),
  day: z.string(),
  level: z.enum(TOUR_LEVELS),
  spots: z.number().int(),
  accepted_count: z.number().int(),
  spots_left: z.number().int(),
  text: z.string(),
  visibility: z.enum(['public', 'followers']),
  status: z.enum(['open', 'closed', 'cancelled']),
  closed_to_requests: z.boolean(),
  moderation_status: z.enum(['visible', 'hidden']),
  journal_enabled: z.boolean(),
  is_author: z.boolean(),
  is_participant: z.boolean(),
  meeting_place: z.string().nullable(),
  meeting_place_set: z.boolean(),
  participants: z.array(z.object({ user: authorSchema, is_author: z.boolean() })).nullable(),
  my_request: z
    .object({
      id: z.string(),
      status: requestStatus,
      message: z.string().nullable(),
      created_at: z.string(),
    })
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Tour = z.infer<typeof tourSchema>;

export const tourPageSchema = z.object({
  items: z.array(tourSchema),
  next_cursor: z.string().nullable(),
});

export const joinRequestSchema = z.object({
  id: z.string(),
  tour_id: z.string(),
  user: authorSchema,
  message: z.string().nullable(),
  status: requestStatus,
  created_at: z.string(),
  updated_at: z.string(),
});
export type JoinRequest = z.infer<typeof joinRequestSchema>;

export const joinRequestPageSchema = z.object({
  items: z.array(joinRequestSchema),
  next_cursor: z.string().nullable(),
});

export const journalEntrySchema = z.object({
  id: z.string(),
  tour_id: z.string(),
  author: authorSchema,
  text: z.string(),
  photos: z.array(postPhotoSchema),
  mine: z.boolean(),
  created_at: z.string(),
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

export const journalPageSchema = z.object({
  items: z.array(journalEntrySchema),
  next_cursor: z.string().nullable(),
});

export const thanksStateSchema = z.object({ report_id: z.string(), thanked: z.boolean() });
export const thanksStatusListSchema = z.object({
  items: z.array(z.object({ report_id: z.string(), thanked: z.boolean(), own: z.boolean() })),
});
export const thanksMineSchema = z.object({
  received: z.number().int(),
  show_on_profile: z.boolean(),
});
export const thanksOfUserSchema = z.object({
  user_id: z.string(),
  count: z.number().int().nullable(),
});

import { z } from 'zod';

import { coverSchema } from '@/features/explore/api';

export const DIFFICULTIES = ['easy', 'moderate', 'demanding'] as const;
export const LEVELS = ['beginner', 'intermediate', 'experienced'] as const;
export const SEAT_STATUSES = ['pending', 'confirmed', 'declined'] as const;
export const LANGUAGES = ['ro', 'en', 'hu', 'de', 'fr', 'it', 'es'] as const;
export type SeatStatus = (typeof SEAT_STATUSES)[number];
export type Language = (typeof LANGUAGES)[number];
export const REASONS = ['spam', 'offensive', 'dangerous', 'personal_data', 'other'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type Level = (typeof LEVELS)[number];
export type Reason = (typeof REASONS)[number];

export const MIN_SEATS = 2;
export const MAX_SEATS = 50;
export const MAX_MESSAGE = 1000;

const personSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});
const placeSchema = z.object({
  lon: z.number(),
  lat: z.number(),
  label: z.string().nullable().optional(),
});

export const tourSchema = z.object({
  id: z.string(),
  title: z.string(),
  organizer: personSchema,
  guide_verified_at: z.string().nullable().optional(),
  trail: z
    .object({
      id: z.string(),
      name: z.string(),
      slug: z.string().nullable().optional(),
      length_m: z.number().nullable().optional(),
      ascent_m: z.number().nullable().optional(),
      duration_s: z.number().nullable().optional(),
      // The trail simplified for an overview map: lon/lat pairs per part.
      line: z.array(z.array(z.tuple([z.number(), z.number()]))).nullable().optional(),
      cover: coverSchema.nullable().optional(),
    })
    .nullable(),
  plan: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  start_at: z.string(),
  meeting_point: placeSchema,
  difficulty: z.enum(DIFFICULTIES),
  required_level: z.enum(LEVELS).nullable().optional(),
  language: z.enum(LANGUAGES).nullable().optional(),
  capacity: z.number(),
  participant_count: z.number(),
  seats_left: z.number(),
  cost: z.object({ amount: z.number(), currency: z.enum(['RON', 'EUR']) }).nullable(),
  included: z.string().nullable().optional(),
  gear: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(['draft', 'published', 'cancelled', 'hidden']),
  is_organizer: z.boolean(),
  joined: z.boolean(),
  my_status: z.enum(SEAT_STATUSES).nullable().optional(),
  my_level: z.enum(LEVELS).nullable(),
  participants: z
    .array(
      z.object({
        user_id: z.string(),
        display_name: z.string(),
        level: z.enum(LEVELS),
        status: z.enum(SEAT_STATUSES),
        joined_at: z.string(),
      }),
    )
    .nullable()
    .optional(),
  pending_count: z.number().nullable().optional(),
  levels: z.record(z.string(), z.number()).nullable().optional(),
});
export type Tour = z.infer<typeof tourSchema>;

export const tourPageSchema = z.object({
  items: z.array(tourSchema),
  next_cursor: z.string().nullable().optional(),
});

export const messageSchema = z.object({
  id: z.string(),
  author: personSchema,
  text: z.string(),
  created_at: z.string(),
  mine: z.boolean(),
});
export type Message = z.infer<typeof messageSchema>;
export const messagePageSchema = z.object({
  items: z.array(messageSchema),
  next_cursor: z.string().nullable().optional(),
});

export const guideStatusSchema = z.object({
  verified: z.boolean(),
  verified_at: z.string().nullable().optional(),
});

export const emptySchema = z.unknown();

export const pointWeatherSchema = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      weather_code: z.number().nullable().optional(),
      temperature_min_c: z.number().nullable().optional(),
      temperature_max_c: z.number().nullable().optional(),
    }),
  ),
});

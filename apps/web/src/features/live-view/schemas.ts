import { z } from 'zod';

const position = z.tuple([z.number(), z.number()]).rest(z.number());

export const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(position),
});
export const multiLineStringSchema = z.object({
  type: z.literal('MultiLineString'),
  coordinates: z.array(z.array(position)),
});
export type LineString = z.infer<typeof lineStringSchema>;
export type PlanGeometry = LineString | z.infer<typeof multiLineStringSchema>;

export const lastPositionSchema = z.object({
  lon: z.number(),
  lat: z.number(),
  accuracy_m: z.number().nullable(),
  recorded_at: z.string(),
  battery_pct: z.number().nullable(),
});
export type LastPosition = z.infer<typeof lastPositionSchema>;

/** `not_sharing`: a fixed link (#1289) whose owner shares nothing right now; nothing else is sent. */
export const SHARE_STATUSES = ['active', 'ended', 'expired', 'not_sharing'] as const;
export type ShareStatus = (typeof SHARE_STATUSES)[number];

/** Response of `GET /api/v1/public/live-shares/{token}`. */
export const publicLiveShareSchema = z.object({
  label: z.string().nullable(),
  status: z.enum(SHARE_STATUSES),
  expires_at: z.string().nullable(),
  last_position: lastPositionSchema.nullable(),
  track: lineStringSchema.nullable(),
  plan: z
    .object({
      name: z.string().nullable(),
      geometry: z.union([lineStringSchema, multiLineStringSchema]),
    })
    .nullable(),
});
export type PublicLiveShare = z.infer<typeof publicLiveShareSchema>;

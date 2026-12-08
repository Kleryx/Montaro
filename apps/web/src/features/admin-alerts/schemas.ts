import { z } from 'zod';

export const ALERT_TYPES = [
  'closure',
  'weather',
  'avalanche',
  'wildlife',
  'rockfall',
  'water',
  'infrastructure',
  'other',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const SEVERITIES = ['info', 'warning', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** The area the API accepts alerts in: west, south, east, north. */
export const COVERAGE_BBOX = [19.5, 43.3, 30.5, 48.6] as const;

export const geometrySchema = z.object({ type: z.string(), coordinates: z.unknown() });
export type Geometry = z.infer<typeof geometrySchema>;

/** A window that repeats every year; `from` and `until` are `MM-DD`, and `until` may be before `from`. */
export const recurrenceSchema = z.object({
  type: z.literal('yearly'),
  from: z.string(),
  until: z.string(),
});
export type Recurrence = z.infer<typeof recurrenceSchema>;

export const alertSchema = z.object({
  id: z.string(),
  type: z.enum(ALERT_TYPES),
  severity: z.enum(SEVERITIES),
  title: z.object({ ro: z.string(), en: z.string().nullable() }),
  body: z.object({ ro: z.string(), en: z.string().nullable() }),
  source: z.object({ name: z.string(), url: z.string() }),
  published_at: z.string(),
  valid_from: z.string(),
  valid_until: z.string().nullable(),
  geometry: geometrySchema,
  trail_ids: z.array(z.string()),
  area_ids: z.array(z.string()),
  recurrence: recurrenceSchema.nullable().optional(),
  /** Computed by the API for today (Romania time); missing means unknown. */
  active_now: z.boolean().optional(),
  updated_at: z.string(),
});
export type Alert = z.infer<typeof alertSchema>;

export const alertListSchema = z.object({ items: z.array(alertSchema) });

/** What `POST` and `PATCH /api/v1/admin/alerts` receive. */
export interface AlertInput {
  type: AlertType;
  severity: Severity;
  title: { ro: string; en: string | null };
  body: { ro: string; en: string | null };
  source: { name: string; url: string };
  published_at: string;
  valid_from: string;
  valid_until: string | null;
  geometry: Geometry;
  trail_ids: string[];
  area_ids: string[];
  /** `null` removes a recurrence. */
  recurrence: Recurrence | null;
}

export const targetHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  slug: z.string().nullable().optional(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export type TargetHit = z.infer<typeof targetHitSchema>;
export const targetSearchSchema = z.object({ items: z.array(targetHitSchema) });

/** The part of an area the form needs to draw it and to warn about drawings outside it. */
export const areaSchema = z.object({
  id: z.string(),
  name: z.string(),
  geometry: geometrySchema,
});
export type Area = z.infer<typeof areaSchema>;

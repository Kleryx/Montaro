import { z } from 'zod';

/** The trail fields an editor may correct, in the order the page shows them. */
export const OVERRIDE_FIELDS = [
  'name',
  'description',
  'from_name',
  'to_name',
  'direction_reversed',
  'hidden',
  'sac_scale_max',
  'website',
] as const;
export type OverrideField = (typeof OVERRIDE_FIELDS)[number];

export const SAC_SCALES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;

export type FieldKind = 'text' | 'longText' | 'bool' | 'sac' | 'url';

export const FIELD_KIND: Record<OverrideField, FieldKind> = {
  name: 'text',
  description: 'longText',
  from_name: 'text',
  to_name: 'text',
  direction_reversed: 'bool',
  hidden: 'bool',
  sac_scale_max: 'sac',
  website: 'url',
};

export const overrideValueSchema = z.union([z.string(), z.boolean(), z.null()]);
export type OverrideValue = z.infer<typeof overrideValueSchema>;

export const overrideSchema = z.object({
  id: z.string(),
  field: z.enum(OVERRIDE_FIELDS),
  value: overrideValueSchema,
  reason: z.string(),
  source_url: z.string().nullable(),
  status: z.enum(['active', 'needs_review']),
  created_by: z.object({ id: z.string(), display_name: z.string() }).nullable(),
  created_at: z.string(),
  geometry_hash_at_creation: z.string().nullable(),
});
export type Override = z.infer<typeof overrideSchema>;

export const overrideListSchema = z.object({ items: z.array(overrideSchema) });

/** A `needs_review` entry: the override plus, when the API sends them, its trail and OSM value. */
export const reviewItemSchema = overrideSchema.extend({
  trail: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
  current_value: overrideValueSchema.optional(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export const reviewPageSchema = z.object({
  items: z.array(reviewItemSchema),
  next_cursor: z.string().nullable().optional(),
});

/** The part of the trail detail the page compares against. */
export const trailSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  from_name: z.string().nullable(),
  to_name: z.string().nullable(),
  description: z.string().nullable(),
  website: z.string().nullable(),
  sac_scale_max: z.string().nullable(),
});
export type Trail = z.infer<typeof trailSchema>;

export const trailHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  slug: z.string().nullable().optional(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export type TrailHit = z.infer<typeof trailHitSchema>;
export const trailSearchSchema = z.object({ items: z.array(trailHitSchema) });

/** The trail's value for `field` today, or `null` when the trail detail does not carry it. */
export function trailValue(trail: Trail, field: OverrideField): OverrideValue {
  switch (field) {
    case 'name':
    case 'from_name':
    case 'to_name':
    case 'description':
    case 'website':
    case 'sac_scale_max':
      return trail[field];
    case 'direction_reversed':
    case 'hidden':
      // Flags that exist only as corrections: without one, the trail is neither reversed nor hidden.
      return false;
  }
}

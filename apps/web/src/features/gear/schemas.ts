import { z } from 'zod';

export const CATEGORIES = ['essential', 'recommended', 'optional'] as const;
export type RecommendationCategory = (typeof CATEGORIES)[number];

const reasonSchema = z.object({
  code: z.string(),
  params: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .default({}),
});

/** `GET /api/v1/gear/recommendations`: explained, rule-based gear; keys are translated on the client. */
export const recommendationsSchema = z.object({
  items: z.array(
    z.object({
      item_key: z.string(),
      category: z.enum(CATEGORIES),
      reasons: z.array(reasonSchema),
    }),
  ),
  inputs: z.object({
    duration_s: z.number().nullable().optional(),
    max_ele_m: z.number().nullable().optional(),
    season: z.string().nullable().optional(),
    forecast_available: z.boolean(),
  }),
  rules_version: z.string(),
});
export type Recommendations = z.infer<typeof recommendationsSchema>;
export type RecommendedItem = Recommendations['items'][number];

export const listItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  checked: z.boolean(),
  inventory_item_id: z.string().nullable().optional(),
  weight_g: z.number().nullable().optional(),
});
export type GearListItem = z.infer<typeof listItemSchema>;

export const gearListSchema = z.object({
  id: z.string(),
  name: z.string(),
  trail_id: z.string().nullable().optional(),
  plan_id: z.string().nullable().optional(),
  items: z.array(listItemSchema),
  total_weight_g: z.number().nullable().optional(),
});
export type GearList = z.infer<typeof gearListSchema>;
export const gearListsSchema = z.object({ items: z.array(gearListSchema) });

export const INVENTORY_CATEGORIES = [
  'clothing',
  'shelter',
  'navigation',
  'safety',
  'food_water',
  'other',
] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const inventoryItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(INVENTORY_CATEGORIES),
  weight_g: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
  expires_on: z.string().nullable().optional(),
});
export type InventoryItem = z.infer<typeof inventoryItemSchema>;
export const inventorySchema = z.object({ items: z.array(inventoryItemSchema) });

export const emptySchema = z.unknown();

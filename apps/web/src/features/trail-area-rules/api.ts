import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const DOGS = ['allowed', 'leashed', 'forbidden', 'unknown'] as const;
export const CAMPING = ['designated_only', 'forbidden', 'allowed', 'unknown'] as const;
export const FIRES = ['forbidden', 'designated_only', 'allowed', 'unknown'] as const;
export const DRONES = ['forbidden', 'permit_required', 'allowed', 'unknown'] as const;
export const FEE = ['none', 'required', 'unknown'] as const;

export const rulesSchema = z.object({
  dogs: z.enum(DOGS),
  camping: z.enum(CAMPING),
  fires: z.enum(FIRES),
  drones: z.enum(DRONES),
  fee: z.enum(FEE),
  fee_note: z.string().nullable(),
  other_ro: z.string().nullable(),
  other_en: z.string().nullable(),
  // `null`: no rules were filled in for the area yet.
  source_url: z.string().nullable(),
  verified_at: z.string().nullable(),
});
export type Rules = z.infer<typeof rulesSchema>;

export const areaRulesSchema = z.object({
  area_id: z.string(),
  name: z.string(),
  rules: rulesSchema,
});
export type AreaRules = z.infer<typeof areaRulesSchema>;

/** `GET /api/v1/trails/{slug}/area-rules`: the protected areas the trail crosses. */
export const trailAreaRulesSchema = z.object({ items: z.array(areaRulesSchema) });

export function areaRulesKey(slug: string) {
  return ['trail-area-rules', slug] as const;
}

export function fetchAreaRules(slug: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/area-rules`, {
    schema: trailAreaRulesSchema,
    signal,
  });
}

import { z } from 'zod';

export const PLAN_INTERVALS = ['month', 'year'] as const;

export const planSchema = z.object({
  id: z.string(),
  price_ron: z.number(),
  interval: z.enum(PLAN_INTERVALS),
  benefits: z.array(z.string()),
});
export type Plan = z.infer<typeof planSchema>;

export const plansSchema = z.object({ items: z.array(planSchema) });

export const checkoutSchema = z.object({ checkout_url: z.string() });
export const portalSchema = z.object({ portal_url: z.string() });

export const entitlementsSchema = z.object({
  supporter: z.boolean(),
  valid_until: z.string().nullable(),
  benefits: z.array(z.string()),
});
export type Entitlements = z.infer<typeof entitlementsSchema>;

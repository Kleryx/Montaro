import { z } from 'zod';

export const PLAN_INTERVALS = ['month', 'year'] as const;

export const planSchema = z.object({
  id: z.string(),
  price_ron: z.number(),
  interval: z.enum(PLAN_INTERVALS),
  benefits: z.array(z.string()),
});
export type Plan = z.infer<typeof planSchema>;

export const planColumnSchema = z.object({
  id: z.string(),
  features: z.array(z.string()),
  limits: z.record(z.string(), z.number().nullable()),
});
export type PlanColumn = z.infer<typeof planColumnSchema>;

export const plansSchema = z.object({
  items: z.array(planSchema),
  catalog: z.array(planColumnSchema).default([]),
  trial_days: z.number().default(0),
});

export const checkoutSchema = z.object({ checkout_url: z.string() });
export const portalSchema = z.object({ portal_url: z.string() });

export { entitlementsSchema, type Entitlements } from '@/lib/entitlements';

import { z } from 'zod';

export const RADII = [200, 500, 1000] as const;
export type Radius = (typeof RADII)[number];
export const LABEL_MAX = 40;
export const MAX_ZONES = 5;

export const zoneSchema = z.object({
  id: z.string(),
  label: z.string(),
  center: z.tuple([z.number(), z.number()]),
  radius_m: z.number(),
});
export type Zone = z.infer<typeof zoneSchema>;

export const zonesSchema = z.object({ items: z.array(zoneSchema) });

export const emptySchema = z.unknown();

export const aggregateOptInSchema = z.object({ enabled: z.boolean() });

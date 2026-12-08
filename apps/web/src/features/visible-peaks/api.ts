import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `GET /api/v1/pois/{id}/visible-peaks`: named peaks sorted by bearing; model based. */
export const visiblePeaksSchema = z.object({
  items: z.array(
    z.object({
      poi_id: z.string(),
      name: z.string(),
      ele_m: z.number(),
      distance_m: z.number(),
      bearing_deg: z.number(),
      elevation_angle_deg: z.number(),
    }),
  ),
  observer: z.object({ lon: z.number(), lat: z.number(), ele_m: z.number() }),
  notice: z.literal('model_based'),
});

export type VisiblePeaks = z.infer<typeof visiblePeaksSchema>;
export type VisiblePeak = VisiblePeaks['items'][number];

/** Only these place categories can be observers. */
export const OBSERVER_CATEGORIES = ['peak', 'viewpoint'] as const;

export function isObserverCategory(category: string): boolean {
  return (OBSERVER_CATEGORIES as readonly string[]).includes(category);
}

export function visiblePeaksKey(placeId: string) {
  return ['visible-peaks', placeId] as const;
}

export function fetchVisiblePeaks(placeId: string, signal?: AbortSignal): Promise<VisiblePeaks> {
  return apiFetch(`/api/v1/pois/${encodeURIComponent(placeId)}/visible-peaks`, {
    schema: visiblePeaksSchema,
    signal,
  });
}

export const CARDINALS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type Cardinal = (typeof CARDINALS)[number];

/** The 8-point compass direction of a bearing in degrees (0 = north, clockwise). */
export function cardinal(bearingDeg: number): Cardinal {
  const normalized = ((bearingDeg % 360) + 360) % 360;
  return CARDINALS[Math.round(normalized / 45) % 8] ?? 'n';
}

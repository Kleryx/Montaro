import { gearListSchema } from '@/features/gear/schemas';
import { apiFetch } from '@/lib/api';

import { type KidsAge, type Pace, tourRecommendationsSchema } from './schemas';

export interface TourParams {
  trailSlug: string;
  date: string;
  /** `HH:MM`, Romania time. */
  departure: string;
  pace: Pace;
  withKids: boolean;
  kidsAge: KidsAge | null;
  withDog: boolean;
}

export const tourKey = (p: TourParams) =>
  [
    'gear',
    'recommendations',
    p.trailSlug,
    p.date,
    p.departure,
    p.pace,
    p.withKids,
    p.kidsAge,
    p.withDog,
  ] as const;

export function fetchTourRecommendations(p: TourParams, signal?: AbortSignal) {
  const query = new URLSearchParams({
    trail_slug: p.trailSlug,
    date: p.date,
    departure: p.departure,
    pace: p.pace,
    with_kids: String(p.withKids),
    with_dog: String(p.withDog),
  });
  if (p.withKids && p.kidsAge) query.set('kids_age', p.kidsAge);
  return apiFetch(`/api/v1/gear/recommendations?${query.toString()}`, {
    schema: tourRecommendationsSchema,
    signal,
  });
}

export const createTourList = (p: TourParams, name: string) =>
  apiFetch('/api/v1/gear/lists/from-recommendations', {
    method: 'POST',
    body: {
      trail_slug: p.trailSlug,
      date: p.date,
      name,
      departure: p.departure,
      pace: p.pace,
      with_kids: p.withKids,
      with_dog: p.withDog,
      ...(p.withKids && p.kidsAge ? { kids_age: p.kidsAge } : {}),
    },
    schema: gearListSchema,
  });

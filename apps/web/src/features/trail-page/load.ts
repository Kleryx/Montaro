import { cache } from 'react';

import { ApiError } from '@/lib/api';

import { fetchTrail, retiredDetailsSchema, type RetiredDetails, type TrailDetail } from './api';

export type TrailLoad =
  | { kind: 'ok'; trail: TrailDetail }
  | { kind: 'retired'; details: RetiredDetails }
  | { kind: 'missing' }
  /** The API could not be reached or answered something else: the browser tries again. */
  | { kind: 'unavailable' };

const SERVER_TIMEOUT_MS = 5000;

/** Loads a trail on the server; every outcome of the contract (200, 404, 410) is a value. */
export const loadTrail = cache(async (slug: string): Promise<TrailLoad> => {
  try {
    return { kind: 'ok', trail: await fetchTrail(slug, AbortSignal.timeout(SERVER_TIMEOUT_MS)) };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) return { kind: 'missing' };
      if (error.status === 410) {
        const details = retiredDetailsSchema.safeParse(error.details);
        return { kind: 'retired', details: details.success ? details.data : {} };
      }
    }
    return { kind: 'unavailable' };
  }
});

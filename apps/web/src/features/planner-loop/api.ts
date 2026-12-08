import { z } from 'zod';

import { routeResponseSchema } from '@/features/planner/api';
import type { Profile } from '@/features/planner/types';
import { apiFetch } from '@/lib/api';

/** `POST /api/v1/routing/loop`: the routing answer of #80 plus the deviation from the target. */
export const loopResponseSchema = routeResponseSchema.extend({
  loop_length_deviation_pct: z.number(),
});
export type LoopResponse = z.infer<typeof loopResponseSchema>;

export interface LoopRequest {
  start: { lon: number; lat: number };
  target_length_m: number;
  profile: Profile;
  seed: number;
}

export function fetchLoop(request: LoopRequest, signal?: AbortSignal): Promise<LoopResponse> {
  return apiFetch('/api/v1/routing/loop', {
    method: 'POST',
    body: {
      start: { lon: request.start.lon, lat: request.start.lat },
      target_length_m: request.target_length_m,
      profile: request.profile,
      seed: request.seed,
    },
    schema: loopResponseSchema,
    signal,
  });
}

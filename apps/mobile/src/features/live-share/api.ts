/** The live-sharing endpoints of the API (`/api/v1/live-shares`). */
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const LIVE_SHARES_PATH = '/api/v1/live-shares';
export const MAX_POSITIONS_PER_REQUEST = 100;

const createdSchema = z.object({
  id: z.string(),
  token: z.string(),
  share_url: z.string(),
  expires_at: z.string(),
  status: z.literal('active'),
});
export type CreatedShare = z.infer<typeof createdSchema>;

const emptySchema = z.unknown();

export interface PositionBody {
  lon: number;
  lat: number;
  accuracy_m: number;
  recorded_at: string;
  battery_pct: number | null;
}

export interface CreateShareInput {
  durationMinutes: number;
  planId: string | null;
  label: string;
}

export interface LiveShareApi {
  create(input: CreateShareInput): Promise<CreatedShare>;
  sendPositions(id: string, positions: PositionBody[]): Promise<void>;
  stop(id: string): Promise<void>;
}

export const liveShareApi: LiveShareApi = {
  create(input) {
    return apiFetch(LIVE_SHARES_PATH, {
      method: 'POST',
      body: { duration_minutes: input.durationMinutes, plan_id: input.planId, label: input.label },
      schema: createdSchema,
    });
  },
  async sendPositions(id, positions) {
    await apiFetch(`${LIVE_SHARES_PATH}/${encodeURIComponent(id)}/positions`, {
      method: 'POST',
      body: { positions },
      schema: emptySchema,
    });
  },
  async stop(id) {
    await apiFetch(`${LIVE_SHARES_PATH}/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
      schema: emptySchema,
    });
  },
};

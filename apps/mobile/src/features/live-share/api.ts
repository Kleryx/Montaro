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

export const LIVE_LINK_PATH = '/api/v1/live-link';
const linkSchema = z.object({ code: z.string(), url: z.string() });
export type LiveLink = z.infer<typeof linkSchema>;
export const LIVE_LINK_KEY = ['live-link'] as const;

/** The person's fixed tracking link (#1289): the same for every share until a new one is made. */
export function fetchLiveLink(signal?: AbortSignal): Promise<LiveLink> {
  return apiFetch(LIVE_LINK_PATH, { schema: linkSchema, signal });
}

/** A new fixed link; the old one stops working at once. */
export function regenerateLiveLink(): Promise<LiveLink> {
  return apiFetch(`${LIVE_LINK_PATH}/regenerate`, { method: 'POST', schema: linkSchema });
}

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

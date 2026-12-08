import { apiFetch } from '@/lib/api';

import { publicLiveShareSchema } from './schemas';

export const liveShareKey = (token: string) => ['live-share', token] as const;

/** Public, no account: the token in the link is the only credential. */
export const fetchLiveShare = (token: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/public/live-shares/${encodeURIComponent(token)}`, {
    schema: publicLiveShareSchema,
    signal,
  });

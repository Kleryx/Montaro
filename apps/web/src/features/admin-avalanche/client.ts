import { apiFetch } from '@/lib/api';

import {
  areaSearchSchema,
  type Bulletin,
  type BulletinInput,
  bulletinPageSchema,
  bulletinSchema,
} from './schemas';

export const BULLETINS_KEY = ['admin', 'avalanche', 'bulletins'] as const;
const BASE = '/api/v1/admin/avalanche-bulletins';

export function listBulletins(cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`${BASE}?${params.toString()}`, { schema: bulletinPageSchema, signal });
}

export function createBulletin(input: BulletinInput): Promise<Bulletin> {
  return apiFetch(BASE, { method: 'POST', body: input, schema: bulletinSchema });
}

export function updateBulletin(id: string, input: BulletinInput): Promise<Bulletin> {
  return apiFetch(`${BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
    schema: bulletinSchema,
  });
}

export function searchAreas(q: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ q, types: 'area', limit: '8' });
  return apiFetch(`/api/v1/search?${params.toString()}`, { schema: areaSearchSchema, signal });
}

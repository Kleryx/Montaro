import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import { type Area, type AreaInput, type AreaPatch, areaListSchema, areaSchema } from './schemas';

export const areasKey = ['admin', 'areas'] as const;

export function listAreas(signal?: AbortSignal) {
  return apiFetch('/api/v1/admin/areas?kind=massif', { schema: areaListSchema, signal });
}

export function createArea(input: AreaInput): Promise<Area> {
  return apiFetch('/api/v1/admin/areas', { method: 'POST', body: input, schema: areaSchema });
}

export function updateArea(id: string, patch: AreaPatch): Promise<Area> {
  return apiFetch(`/api/v1/admin/areas/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
    schema: areaSchema,
  });
}

export function deleteArea(id: string): Promise<void> {
  return apiFetch(`/api/v1/admin/areas/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.undefined(),
  });
}

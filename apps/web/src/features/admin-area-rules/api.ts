import { z } from 'zod';

import { areaRulesSchema, type Rules } from '@/features/trail-area-rules/api';
import { apiFetch } from '@/lib/api';

export const editableAreasSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string(), has_rules: z.boolean() })),
});

export const areasKey = ['admin', 'area-rules', 'areas'] as const;
export const rulesKey = (areaId: string) => ['admin', 'area-rules', areaId] as const;

export function listEditableAreas(signal?: AbortSignal) {
  return apiFetch('/api/v1/admin/area-rules/areas', { schema: editableAreasSchema, signal });
}

export function fetchRules(areaId: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/admin/areas/${encodeURIComponent(areaId)}/rules`, {
    schema: areaRulesSchema,
    signal,
  });
}

/** `PUT /api/v1/admin/areas/{id}/rules`: the source and the date it was checked are required. */
export type RulesInput = Omit<Rules, 'source_url' | 'verified_at'> & {
  source_url: string;
  verified_at: string;
};

export function saveRules(areaId: string, input: RulesInput) {
  return apiFetch(`/api/v1/admin/areas/${encodeURIComponent(areaId)}/rules`, {
    method: 'PUT',
    body: input,
    schema: areaRulesSchema,
  });
}

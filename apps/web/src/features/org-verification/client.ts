import { apiFetch } from '@/lib/api';

import {
  type OrgRequestInput,
  orgRequestListSchema,
  orgRequestSchema,
  type ScopeType,
  scopeSearchSchema,
} from './schemas';

export const myOrgRequestsKey = ['org-verification', 'mine'] as const;

export function fetchMyRequests(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/organization-requests', { schema: orgRequestListSchema, signal });
}

export function createRequest(input: OrgRequestInput) {
  return apiFetch('/api/v1/me/organization-requests', {
    method: 'POST',
    body: input,
    schema: orgRequestSchema,
  });
}

export function searchScope(type: ScopeType, q: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/search?q=${encodeURIComponent(q)}&types=${type}&limit=8`, {
    schema: scopeSearchSchema,
    signal,
  });
}

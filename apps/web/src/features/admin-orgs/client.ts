import { apiFetch } from '@/lib/api';

import type { OrgStatus } from '../org-verification/schemas';

import { adminOrgPageSchema, adminOrgRequestSchema } from './schemas';

export const adminOrgsKey = (status: OrgStatus | null) =>
  ['admin', 'org-requests', status] as const;

export function listOrgRequests(
  status: OrgStatus | null,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/admin/organization-requests${query ? `?${query}` : ''}`, {
    schema: adminOrgPageSchema,
    signal,
  });
}

const base = (id: string) => `/api/v1/admin/organization-requests/${encodeURIComponent(id)}`;

export function approveRequest(id: string) {
  return apiFetch(`${base(id)}/approve`, { method: 'POST', schema: adminOrgRequestSchema });
}

export function rejectRequest(id: string, note: string) {
  return apiFetch(`${base(id)}/reject`, {
    method: 'POST',
    body: { note },
    schema: adminOrgRequestSchema,
  });
}

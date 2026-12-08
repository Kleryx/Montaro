import { apiFetch } from '@/lib/api';

import {
  type Alert,
  type AlertInput,
  alertListSchema,
  alertSchema,
  areaSchema,
  COVERAGE_BBOX,
  targetSearchSchema,
} from './schemas';

export const alertsKey = (includeExpired: boolean) =>
  ['admin', 'alerts', includeExpired ? 'all' : 'active'] as const;

/** Alerts inside the covered area; expired ones only when `includeExpired` is set. */
export function listAlerts(includeExpired: boolean, signal?: AbortSignal) {
  const params = new URLSearchParams({
    bbox: COVERAGE_BBOX.join(','),
    include_expired: String(includeExpired),
  });
  return apiFetch(`/api/v1/alerts?${params.toString()}`, { schema: alertListSchema, signal });
}

export function createAlert(input: AlertInput): Promise<Alert> {
  return apiFetch('/api/v1/admin/alerts', { method: 'POST', body: input, schema: alertSchema });
}

export function updateAlert(id: string, input: AlertInput): Promise<Alert> {
  return apiFetch(`/api/v1/admin/alerts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
    schema: alertSchema,
  });
}

export function expireAlert(id: string): Promise<Alert> {
  return apiFetch(`/api/v1/admin/alerts/${encodeURIComponent(id)}/expire`, {
    method: 'POST',
    schema: alertSchema,
  });
}

export function searchTargets(q: string, type: 'trail' | 'area', signal?: AbortSignal) {
  const params = new URLSearchParams({ q, types: type, limit: '8' });
  return apiFetch(`/api/v1/search?${params.toString()}`, { schema: targetSearchSchema, signal });
}

/** The outline of an area, to draw it for a park admin. */
export function getArea(id: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/areas/${encodeURIComponent(id)}`, { schema: areaSchema, signal });
}

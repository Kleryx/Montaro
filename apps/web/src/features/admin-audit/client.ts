import { API_URL, ApiError, apiFetch } from '@/lib/api';

import { type AuditFilters, auditPageSchema } from './schemas';

export const auditKey = (filters: AuditFilters) => ['admin', 'audit', filters] as const;

function startOfDay(day: string): string {
  return new Date(`${day}T00:00:00`).toISOString();
}
function endOfDay(day: string): string {
  return new Date(`${day}T23:59:59.999`).toISOString();
}

export function filterParams(filters: AuditFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ['actor_id', 'action', 'target_type', 'target_id'] as const) {
    const value = filters[key].trim();
    if (value) params.set(key, value);
  }
  if (filters.from) params.set('from', startOfDay(filters.from));
  if (filters.to) params.set('to', endOfDay(filters.to));
  return params;
}

export function listAudit(filters: AuditFilters, cursor: string | null, signal?: AbortSignal) {
  const params = filterParams(filters);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/admin/audit${query ? `?${query}` : ''}`, {
    schema: auditPageSchema,
    signal,
  });
}

/** Downloads the CSV for the current filters; failures (e.g. `export_too_large`) become `ApiError`. */
export async function exportAudit(filters: AuditFilters): Promise<Blob> {
  const query = filterParams(filters).toString();
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/admin/audit/export.csv${query ? `?${query}` : ''}`, {
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* not JSON: keep the generic error */
    }
    throw new ApiError(code, response.status, message);
  }
  return response.blob();
}

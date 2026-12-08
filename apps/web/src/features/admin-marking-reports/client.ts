import { z } from 'zod';

import { API_URL, ApiError, apiFetch } from '@/lib/api';

export const REPORT_STATUSES = ['open', 'forwarded', 'fixed', 'rejected'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type StatusFilter = ReportStatus | 'all';
export const MAX_NOTE = 500;

export const adminReportSchema = z.object({
  id: z.string(),
  trail_id: z.string().nullable(),
  trail_name: z.string().nullable(),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
  kind: z.enum(['missing', 'damaged', 'confusing', 'painted_over', 'other']),
  text: z.string().nullable(),
  observed_on: z.string(),
  photos_count: z.number(),
  status: z.enum(REPORT_STATUSES),
  note: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type AdminReport = z.infer<typeof adminReportSchema>;

const listSchema = z.object({ items: z.array(adminReportSchema) });

export interface ReportFilters {
  status: StatusFilter;
  areaId: string;
}

export const reportsKey = (filters: ReportFilters) =>
  ['admin', 'marking-reports', filters] as const;

function params(filters: ReportFilters): URLSearchParams {
  const query = new URLSearchParams();
  // `status=all` is not a list filter: the list simply omits it.
  if (filters.status !== 'all') query.set('status', filters.status);
  if (filters.areaId) query.set('area_id', filters.areaId);
  return query;
}

export function listReports(filters: ReportFilters, signal?: AbortSignal) {
  const query = params(filters).toString();
  return apiFetch(`/api/v1/admin/marking-reports${query ? `?${query}` : ''}`, {
    schema: listSchema,
    signal,
  });
}

export function updateReport(id: string, input: { status: ReportStatus; note: string | null }) {
  return apiFetch(`/api/v1/admin/marking-reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
    schema: adminReportSchema,
  });
}

/** Downloads the export for the current filters; failures become `ApiError`. */
export async function exportReports(
  format: 'geojson' | 'csv',
  filters: ReportFilters,
): Promise<Blob> {
  const query = params(filters);
  query.set('format', format);
  // The export defaults to open reports, so "all" must be asked for explicitly.
  query.set('status', filters.status);
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/admin/marking-reports/export?${query.toString()}`, {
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

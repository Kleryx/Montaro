import { API_URL, ApiError, apiFetch } from '@/lib/api';

import { type InsightFilters, insightsSchema } from './schemas';

export const insightsKey = (filters: InsightFilters) => ['admin', 'park-insights', filters] as const;

export function filterParams(filters: InsightFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.area_id) params.set('area_id', filters.area_id);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  return params;
}

export function fetchInsights(filters: InsightFilters, signal?: AbortSignal) {
  const query = filterParams(filters).toString();
  return apiFetch(`/api/v1/admin/insights${query ? `?${query}` : ''}`, {
    schema: insightsSchema,
    signal,
  });
}

/** Downloads the CSV for the current filters; failures become `ApiError`. */
export async function exportInsights(filters: InsightFilters): Promise<Blob> {
  const query = filterParams(filters).toString();
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/admin/insights/export.csv${query ? `?${query}` : ''}`, {
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) {
    throw new ApiError('http_error', response.status, `HTTP ${response.status}`);
  }
  return response.blob();
}

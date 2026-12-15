import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const PEAK_SORTS = ['ele', 'name', 'distance'] as const;
export type PeakSort = (typeof PEAK_SORTS)[number];
export const PEAKS_PAGE_SIZE = 30;

const peakSchema = z.object({
  id: z.string(),
  name: z.string(),
  ele_m: z.number().nullable(),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
  massif: z.string().nullable(),
  distance_m: z.number().nullable().optional(),
});

export const peaksPageSchema = z.object({
  items: z.array(peakSchema),
  total: z.number(),
  offset: z.number(),
  limit: z.number(),
  attribution: z.array(z.string()).optional(),
});
export type PeaksPage = z.infer<typeof peaksPageSchema>;
export type IndexPeak = PeaksPage['items'][number];

const massifsSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});

export interface PeaksFilters {
  q: string;
  massifId: string;
  minEle: string;
  sort: PeakSort;
  position: { lon: number; lat: number } | null;
}

export const peaksIndexKey = (filters: PeaksFilters) => ['peaks-index', filters] as const;
export const massifsKey = ['peaks-index', 'massifs'] as const;

export function fetchPeaksPage(
  filters: PeaksFilters,
  offset: number,
  signal?: AbortSignal,
): Promise<PeaksPage> {
  const params = new URLSearchParams({
    sort: filters.sort,
    offset: String(offset),
    limit: String(PEAKS_PAGE_SIZE),
  });
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.massifId) params.set('massif_id', filters.massifId);
  if (filters.minEle) params.set('min_ele_m', filters.minEle);
  if (filters.position) {
    params.set('lon', String(filters.position.lon));
    params.set('lat', String(filters.position.lat));
  }
  return apiFetch(`/api/v1/pois/peaks?${params}`, { schema: peaksPageSchema, signal });
}

export function fetchMassifs(signal?: AbortSignal) {
  return apiFetch('/api/v1/trails/areas', { schema: massifsSchema, signal });
}

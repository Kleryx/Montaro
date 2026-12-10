'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

/**
 * Public address of `snow/snow-index.json` in the tiles bucket, written by `montaro-pipelines snow
 * update` (#714). Empty means no snow layer: the panel says so, nothing is drawn.
 */
const INDEX_URL = process.env.NEXT_PUBLIC_MONTARO_SNOW_INDEX_URL ?? '';

const legendStopSchema = z.object({
  value: z.number(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  opacity: z.number().min(0).max(1),
});

export const snowIndexSchema = z.object({
  version: z.literal(1),
  /** Date of the satellite image, `YYYY-MM-DD`. */
  image_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** File name inside the same folder as the index. */
  file: z.string().regex(/^snow-\d{8}\.pmtiles$/),
  attribution: z.string().min(1),
  attribution_url: z.string().nullable().optional(),
  snow_min_percent: z.number(),
  legend: z.object({
    unit: z.string(),
    stops: z.array(legendStopSchema).min(2),
    unknown_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  }),
});

export type SnowIndex = z.infer<typeof snowIndexSchema>;

export interface SnowSource {
  index: SnowIndex;
  /** Address of the PMTiles file of that image date. */
  fileUrl: string;
}

async function fetchIndex(signal: AbortSignal): Promise<SnowSource> {
  const response = await fetch(INDEX_URL, { signal });
  if (!response.ok) throw new Error(`Snow index: HTTP ${response.status}`);
  const index = snowIndexSchema.parse(await response.json());
  const base = new URL(INDEX_URL, window.location.href);
  return { index, fileUrl: new URL(index.file, base).toString() };
}

/** The published snow index; a missing or broken one is an error, never an empty layer. */
export function useSnowIndex() {
  return useQuery({
    queryKey: ['map', 'snow-index', INDEX_URL],
    queryFn: ({ signal }) => fetchIndex(signal),
    enabled: INDEX_URL !== '',
    staleTime: 30 * 60_000,
    refetchInterval: 6 * 3600_000,
    retry: 1,
  });
}

export const SNOW_CONFIGURED = INDEX_URL !== '';

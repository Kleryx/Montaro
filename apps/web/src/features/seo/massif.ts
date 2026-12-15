import { cache } from 'react';
import { z } from 'zod';

import { trailSummarySchema, type TrailSummary } from '@/features/explore/api';
import { ApiError, apiFetch } from '@/lib/api';

const GENERIC_PREFIXES = ['muntii ', 'muntele ', 'masivul ', 'depresiunea '];
const SERVER_TIMEOUT_MS = 5000;
/** The trail list of a massif follows `next_cursor` for at most this many pages of 100. */
const MAX_TRAIL_PAGES = 3;

/**
 * The path segment of a massif's page: its name without diacritics, as lower case words joined
 * by `-`, without a generic first word. The API computes the same ("Munții Făgăraș" is `fagaras`).
 */
export function massifSlug(name: string): string {
  let text = name
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  for (const prefix of GENERIC_PREFIXES) {
    if (text.startsWith(prefix) && text.length > prefix.length) {
      text = text.slice(prefix.length);
      break;
    }
  }
  return text.replace(/\s+/g, '-');
}

const hutSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable(),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }).loose(),
});
export type MassifHut = z.infer<typeof hutSchema>;

export const massifDetailSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  bbox: z.array(z.number()).nullable(),
  trail_count: z.number(),
  max_ele_m: z.number().nullable(),
  huts: z.array(hutSchema),
});
export type MassifDetail = z.infer<typeof massifDetailSchema>;

const massifSlugsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      trail_count: z.number(),
      slug: z.string().nullable().optional(),
    }),
  ),
});

const trailPageSchema = z.object({
  items: z.array(trailSummarySchema),
  next_cursor: z.string().nullable(),
  total_estimate: z.number(),
});

export type MassifLoad =
  | { kind: 'ok'; massif: MassifDetail; trails: TrailSummary[] }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

async function loadTrails(areaId: string): Promise<TrailSummary[]> {
  const trails: TrailSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_TRAIL_PAGES; page += 1) {
    const params = new URLSearchParams({ area_id: areaId, limit: '100', sort: 'length_desc' });
    if (cursor) params.set('cursor', cursor);
    const result: z.infer<typeof trailPageSchema> = await apiFetch(
      `/api/v1/trails?${params.toString()}`,
      { schema: trailPageSchema, signal: AbortSignal.timeout(SERVER_TIMEOUT_MS) },
    );
    trails.push(...result.items);
    cursor = result.next_cursor;
    if (!cursor) break;
  }
  return trails;
}

/** Loads a massif on the server; a missing massif (404) is a value, any other failure too. */
export const loadMassif = cache(async (slug: string): Promise<MassifLoad> => {
  try {
    const massif = await apiFetch(`/api/v1/trails/areas/${encodeURIComponent(slug)}`, {
      schema: massifDetailSchema,
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    return { kind: 'ok', massif, trails: await loadTrails(massif.id) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { kind: 'missing' };
    return { kind: 'unavailable' };
  }
});

/** Slugs of the massifs that have at least one trail, for the sitemap. */
export async function collectMassifSlugs(): Promise<string[]> {
  const list = await apiFetch('/api/v1/trails/areas', { schema: massifSlugsSchema });
  const slugs = new Set<string>();
  for (const item of list.items) {
    const slug = item.slug ?? massifSlug(item.name);
    if (slug && item.trail_count > 0) slugs.add(slug);
  }
  return [...slugs];
}

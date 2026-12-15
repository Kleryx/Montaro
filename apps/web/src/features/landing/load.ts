import { z } from 'zod';

import { fetchTrail } from '@/features/trail-page/api';
import { apiFetch } from '@/lib/api';
import {
  trailPageSchema,
  fetchMassifs,
  fetchTrailPage,
  type MassifList,
  type TrailSummary,
} from '@/features/explore/api';

export type LandingTrails =
  | { kind: 'ok'; trails: TrailSummary[]; popular: boolean }
  | { kind: 'unavailable' };

/** A member who chose to be listed (#1177): a display name and the month of joining, nothing more. */
export const membersSchema = z.object({
  items: z.array(z.object({ name: z.string(), joined_at: z.string() })),
});
export type LandingMember = z.infer<typeof membersSchema>['items'][number];

export interface LandingArea {
  id: string;
  name: string;
}

/** The discovery tabs at the bottom (#656, #660): only what the database has; an empty list is not shown. */
export interface LandingLinks {
  massifs: (LandingArea & { trailCount: number })[];
  parks: LandingArea[];
  trails: TrailSummary[];
}

export interface LandingData {
  trails: LandingTrails;
  links: LandingLinks;
  /** New members who opted in to be listed (#1177); empty when none or when they could not load. */
  members: LandingMember[];
  /** The line of a real trail (the longest), `[lon, lat]` points, for the hero animation (#685); null when unknown. */
  route: [number, number][] | null;
}

/** Points kept of the route: enough for the shape, light for the page. */
const ROUTE_POINTS = 240;

/** The geometry of the trail as one thinned line; null when the API has none. */
async function loadRoute(slug: string | undefined): Promise<[number, number][] | null> {
  if (!slug) return null;
  try {
    const trail = await fetchTrail(slug, AbortSignal.timeout(SERVER_TIMEOUT_MS));
    const points = (trail.geometry?.coordinates ?? []).flat().map((c): [number, number] => [c[0], c[1]]);
    if (points.length < 2) return null;
    const step = Math.max(1, Math.ceil(points.length / ROUTE_POINTS));
    const kept = points.filter((_, i) => i % step === 0);
    const last = points[points.length - 1]!;
    if (kept[kept.length - 1] !== last) kept.push(last);
    return kept;
  } catch {
    return null;
  }
}

const SERVER_TIMEOUT_MS = 5000;
/** Cards in the row under the hero. */
const ROW_COUNT = 10;
/** Links of a discovery tab (#660). */
const COLUMN_COUNT = 15;
/** Cards in the carousel of the most popular trails (#1177). */
const POPULAR_COUNT = 8;

/**
 * The protected areas (national and natural parks, `areas.kind = protected_area`) that the loaded
 * trails go through. The API has no public list of parks, so these come from the trails: real
 * areas of the database, never made up.
 */
function parksOf(trails: TrailSummary[]): LandingArea[] {
  const parks = new Map<string, string>();
  for (const trail of trails) {
    for (const area of trail.areas) {
      const name = area.name?.trim();
      if (area.kind === 'protected_area' && name && !parks.has(area.id)) parks.set(area.id, name);
    }
  }
  return [...parks]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ro'))
    .slice(0, COLUMN_COUNT);
}

/** The massifs with the most trails first. */
function massifsOf(list: MassifList): LandingLinks['massifs'] {
  return list.items
    .filter((item) => item.trail_count > 0 && item.name.trim())
    .sort((a, b) => b.trail_count - a.trail_count || a.name.localeCompare(b.name, 'ro'))
    .slice(0, COLUMN_COUNT)
    .map((item) => ({ id: item.id, name: item.name, trailCount: item.trail_count }));
}

/**
 * Trails and areas of the landing page, from the API. A failure is a value, not a throw: the trail
 * row says it could not load, and a column that could not load is left out.
 */
export async function loadLanding(locale: string): Promise<LandingData> {
  const [page, massifs, longestPage, popularPage, membersPage] = await Promise.allSettled([
    fetchTrailPage(
      new URLSearchParams({ locale }).toString(),
      null,
      AbortSignal.timeout(SERVER_TIMEOUT_MS),
    ),
    fetchMassifs(AbortSignal.timeout(SERVER_TIMEOUT_MS)),
    fetchTrailPage(
      new URLSearchParams({ locale, sort: 'length_desc' }).toString(),
      null,
      AbortSignal.timeout(SERVER_TIMEOUT_MS),
    ),
    // The trails saved by the most people; the API lists none when nobody saved any.
    apiFetch(`/api/v1/trails/popular?limit=${POPULAR_COUNT}`, {
      schema: trailPageSchema,
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    }),
    apiFetch('/api/v1/public/new-members', {
      schema: membersSchema,
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    }),
  ]);
  const popular = popularPage.status === 'fulfilled' ? popularPage.value.items : [];
  const longestItems = longestPage.status === 'fulfilled' ? longestPage.value.items : [];
  const route = await loadRoute(longestItems[0]?.slug);
  const all = page.status === 'fulfilled' ? page.value.items : [];
  return {
    route,
    members: membersPage.status === 'fulfilled' ? membersPage.value.items : [],
    trails:
      popular.length > 0
        ? { kind: 'ok', trails: popular, popular: true }
        : page.status === 'fulfilled'
          ? { kind: 'ok', trails: all.slice(0, ROW_COUNT), popular: false }
          : { kind: 'unavailable' },
    links: {
      massifs: massifs.status === 'fulfilled' ? massifsOf(massifs.value) : [],
      parks: parksOf(all),
      trails: all.slice(0, COLUMN_COUNT),
    },
  };
}

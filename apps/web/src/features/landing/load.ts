import { fetchTrail } from '@/features/trail-page/api';
import {
  fetchMassifs,
  fetchTrailPage,
  type MassifList,
  type TrailSummary,
} from '@/features/explore/api';

export type LandingTrails = { kind: 'ok'; trails: TrailSummary[] } | { kind: 'unavailable' };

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
  /** The longest trails, for the carousel (#680); empty when they could not load. */
  longest: TrailSummary[];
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
/** Cards in the carousel of the longest trails (#680). */
const LONGEST_COUNT = 8;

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
  const [page, massifs, longestPage] = await Promise.allSettled([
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
  ]);
  const longestItems = longestPage.status === 'fulfilled' ? longestPage.value.items : [];
  const route = await loadRoute(longestItems[0]?.slug);
  const all = page.status === 'fulfilled' ? page.value.items : [];
  return {
    route,
    longest: longestPage.status === 'fulfilled' ? longestPage.value.items.slice(0, LONGEST_COUNT) : [],
    trails:
      page.status === 'fulfilled'
        ? { kind: 'ok', trails: all.slice(0, ROW_COUNT) }
        : { kind: 'unavailable' },
    links: {
      massifs: massifs.status === 'fulfilled' ? massifsOf(massifs.value) : [],
      parks: parksOf(all),
      trails: all.slice(0, COLUMN_COUNT),
    },
  };
}

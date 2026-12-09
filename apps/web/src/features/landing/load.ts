import { fetchTrailPage, type TrailSummary } from '@/features/explore/api';

export type LandingTrails = { kind: 'ok'; trails: TrailSummary[] } | { kind: 'unavailable' };

const SERVER_TIMEOUT_MS = 5000;
const COUNT = 6;

/** A few active trails from the database, for the landing page; a failure is a value, not a throw. */
export async function loadLandingTrails(locale: string): Promise<LandingTrails> {
  try {
    const page = await fetchTrailPage(
      new URLSearchParams({ locale }).toString(),
      null,
      AbortSignal.timeout(SERVER_TIMEOUT_MS),
    );
    return { kind: 'ok', trails: page.items.slice(0, COUNT) };
  } catch {
    return { kind: 'unavailable' };
  }
}

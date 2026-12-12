import { type Marking, type MarkingLocale, markingLabel } from '@montaro/geo';

import type { TrailDetail } from '@/features/trail-page/api';
import type { Direction } from '@/features/trail-page/context';
import { formatLength, splitDuration } from '@/features/trail-page/format';
import type { TrailProfile } from '@/features/trail-profile/api';

/** POIs farther than this from the trail are not part of the description. */
export const MAX_POI_DISTANCE_M = 50;

export interface NarrativeStage {
  kind: 'stage';
  /** `null` = the OpenStreetMap relation has no name for this end. */
  from: string | null;
  to: string | null;
  fromAltitude: string | null;
  toAltitude: string | null;
  distance: string | null;
  ascent: string | null;
  descent: string | null;
}
export interface NarrativeMarking {
  kind: 'marking';
  /** `null` = the marking is not known. */
  marking: string | null;
}
export interface NarrativeGap {
  kind: 'gap';
  from: string;
  to: string;
}
export interface NarrativeSummary {
  kind: 'summary';
  length: string | null;
  ascent: string | null;
  descent: string | null;
  /** `{ hours, minutes }` or `null` when the duration is not known. */
  duration: { hours: number; minutes: number } | null;
}
export type NarrativeItem = NarrativeMarking | NarrativeStage | NarrativeGap | NarrativeSummary;

const INTL_LOCALE: Record<MarkingLocale, string> = { ro: 'ro-RO', en: 'en-GB' };

interface Waypoint {
  name: string | null;
  at: number;
  altitude: number | null;
}

/** The first index whose value is not below `value` (`values` is sorted); `length` if none. */
function lowerBound(values: readonly number[], value: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((values[mid] as number) < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The first index whose value is above `value` (`values` is sorted); `length` if none. */
function upperBound(values: readonly number[], value: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((values[mid] as number) <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Elevation at `at` metres, interpolated between samples; `null` if either neighbour is unknown. */
function elevationAt(profile: TrailProfile | null, at: number): number | null {
  if (!profile) return null;
  const d = profile.distances_m;
  const e = profile.elevations_m;
  // Binary search: a trail of thousands of samples has hundreds of places to look up.
  const i = lowerBound(d, at - 1e-6);
  if (i >= d.length) return null;
  const here = d[i] as number;
  if (Math.abs(here - at) < 1e-6) return e[i] ?? null;
  if (i === 0) return null;
  const a = e[i - 1] ?? null;
  const b = e[i] ?? null;
  if (a === null || b === null) return null;
  const from = d[i - 1] as number;
  return a + ((b - a) * (at - from)) / (here - from);
}

const partIndexCache = new WeakMap<TrailProfile, Int32Array>();

/** The part of every sample (`-1` = in no part), computed once per profile. */
function partIndexes(profile: TrailProfile): Int32Array {
  const cached = partIndexCache.get(profile);
  if (cached) return cached;
  const result = new Int32Array(profile.distances_m.length).fill(-1);
  // From the last part to the first, so that the first matching part wins, as `findIndex` does.
  for (let k = profile.parts.length - 1; k >= 0; k--) {
    const part = profile.parts[k];
    if (!part) continue;
    const end = Math.min(part.end_index, result.length - 1);
    for (let i = Math.max(part.start_index, 0); i <= end; i++) result[i] = k;
  }
  partIndexCache.set(profile, result);
  return result;
}

function partOf(profile: TrailProfile, index: number): number {
  return partIndexes(profile)[index] ?? -1;
}

/**
 * Ascent and descent between two distances. Samples with an unknown elevation make the result
 * unknown (never 0); pairs that straddle a gap between parts are skipped, as there is no trail.
 */
function climb(
  profile: TrailProfile | null,
  from: number,
  to: number,
): { ascent: number; descent: number } | null {
  if (!profile || to <= from) return null;
  const points: { at: number; e: number | null; part: number }[] = [];
  const startE = elevationAt(profile, from);
  const endE = elevationAt(profile, to);
  const d = profile.distances_m;
  const firstInside = upperBound(d, from);
  const lastInside = lowerBound(d, to) - 1;
  const inside: number[] = [];
  if (firstInside < d.length) for (let i = firstInside; i <= lastInside; i++) inside.push(i);
  const before = firstInside >= d.length ? d.length - 1 : firstInside - 1;
  points.push({ at: from, e: startE, part: partOf(profile, Math.max(0, before)) });
  for (const i of inside)
    points.push({
      at: d[i] as number,
      e: profile.elevations_m[i] ?? null,
      part: partOf(profile, i),
    });
  const afterIdx = lowerBound(d, to);
  points.push({
    at: to,
    e: endE,
    part: partOf(profile, afterIdx >= d.length ? d.length - 1 : afterIdx),
  });

  let ascent = 0;
  let descent = 0;
  let counted = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    if (a.part !== b.part && a.part !== -1 && b.part !== -1) continue;
    if (a.e === null || b.e === null) return null;
    const delta = b.e - a.e;
    if (delta > 0) ascent += delta;
    else descent -= delta;
    counted++;
  }
  return counted === 0 ? null : { ascent, descent };
}

/**
 * The step-by-step description of a trail, built only from its data: start, named points within
 * 50 m of the trail, end. Distances are counted in the chosen `direction`. Missing data is `null`,
 * never 0. The text itself comes from the translations.
 */
export function buildNarrative(
  trail: TrailDetail,
  profile: TrailProfile | null,
  locale: MarkingLocale,
  direction: Direction = 'forward',
): NarrativeItem[] {
  const reverse = direction === 'reverse';
  const nf = (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(INTL_LOCALE[locale], {
      useGrouping: 'always' as unknown as boolean,
      ...options,
    }).format(value);
  const metres = (value: number | null) => (value === null ? null : `${nf(Math.round(value))} m`);

  const total = profile?.distances_m.at(-1) ?? trail.length_m;
  const items: NarrativeItem[] = [];

  const marking = trail.marking as Marking | null;
  const known = marking !== null && !(marking.shape === 'unknown' && marking.color === 'unknown');
  items.push({ kind: 'marking', marking: known ? markingLabel(marking, locale) : null });

  const startName = (reverse ? trail.to_name : trail.from_name) ?? null;
  const endName = (reverse ? trail.from_name : trail.to_name) ?? null;
  const waypoints: Waypoint[] = [{ name: startName, at: 0, altitude: elevationAt(profile, 0) }];
  if (total !== null) {
    const pois = trail.pois
      .filter((p) => p.name && p.distance_from_trail_m <= MAX_POI_DISTANCE_M)
      .map((p) => ({ poi: p, at: reverse ? total - p.distance_along_m : p.distance_along_m }))
      .filter(({ at }) => at > 0 && at < total)
      .sort((a, b) => a.at - b.at);
    for (const { poi, at } of pois)
      waypoints.push({ name: poi.name, at, altitude: poi.ele_m ?? elevationAt(profile, at) });
    waypoints.push({ name: endName, at: total, altitude: elevationAt(profile, total) });
  }

  if (total !== null) {
    for (let i = 1; i < waypoints.length; i++) {
      const a = waypoints[i - 1];
      const b = waypoints[i];
      if (!a || !b) continue;
      const c = climb(profile, a.at, b.at);
      items.push({
        kind: 'stage',
        from: a.name,
        to: b.name,
        fromAltitude: metres(a.altitude),
        toAltitude: metres(b.altitude),
        distance: formatLength(b.at - a.at, nf),
        ascent: c ? metres(c.ascent) : null,
        descent: c ? metres(c.descent) : null,
      });
    }
  } else {
    items.push({
      kind: 'stage',
      from: startName,
      to: endName,
      fromAltitude: null,
      toAltitude: null,
      distance: null,
      ascent: null,
      descent: null,
    });
  }

  if (profile) {
    const km = (m: number) => nf(m / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    for (let i = 1; i < profile.parts.length; i++) {
      const start = profile.distances_m[profile.parts[i - 1]?.end_index ?? -1];
      const end = profile.distances_m[profile.parts[i]?.start_index ?? -1];
      if (start !== undefined && end !== undefined && end > start)
        items.push({ kind: 'gap', from: km(start), to: km(end) });
    }
  }

  const ascent = profile ? profile.ascent_m : reverse ? trail.descent_m : trail.ascent_m;
  const descent = profile ? profile.descent_m : reverse ? trail.ascent_m : trail.descent_m;
  const seconds = reverse ? trail.duration_reverse_s : trail.duration_s;
  items.push({
    kind: 'summary',
    length: total === null ? null : formatLength(total, nf),
    ascent: metres(ascent),
    descent: metres(descent),
    duration: seconds === null ? null : splitDuration(seconds),
  });
  return items;
}

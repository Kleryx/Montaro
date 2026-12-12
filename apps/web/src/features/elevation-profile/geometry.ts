/** Pure helpers of the elevation profile: scales, line paths, local grade and table rows. */

export interface ProfilePart {
  start_index: number;
  end_index: number;
}

export interface SteepSection {
  start_m: number;
  end_m: number;
  grade_pct: number;
}

/** A linear scale from `domain` to `range`; a flat domain maps to the middle of the range. */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/** The inverse of `linearScale`: from the range back to the domain. */
export function invertScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  return linearScale(range, domain);
}

/** The [min, max] of the known elevations, or `null` when every value is unknown. */
export function elevationExtent(elevations: readonly (number | null)[]): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (const value of elevations) {
    if (value === null) continue;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return min === Infinity ? null : [min, max];
}

/**
 * The runs of consecutive samples that can be joined by a line. A new run starts at every part
 * boundary (an OpenStreetMap gap) and at every unknown elevation, so the line is interrupted there.
 */
export function continuousRuns(
  elevations: readonly (number | null)[],
  parts: readonly ProfilePart[],
): number[][] {
  const runs: number[][] = [];
  for (const part of parts) {
    let run: number[] = [];
    const end = Math.min(part.end_index, elevations.length - 1);
    for (let i = Math.max(part.start_index, 0); i <= end; i += 1) {
      if (elevations[i] === null || elevations[i] === undefined) {
        if (run.length > 0) runs.push(run);
        run = [];
      } else {
        run.push(i);
      }
    }
    if (run.length > 0) runs.push(run);
  }
  return runs;
}

/**
 * A run reduced to what a screen can show: per pixel column, the first, lowest, highest and last
 * sample, in order. Peaks and dips stay, so the line looks the same; thousands of samples that fall
 * on the same pixel are not drawn. A run of at most `maxPoints` samples is returned as it is.
 */
export function decimateRun(
  run: readonly number[],
  x: (index: number) => number,
  y: (index: number) => number,
  maxPoints = 2000,
): readonly number[] {
  if (run.length <= maxPoints) return run;
  const result: number[] = [];
  let column = Number.NaN;
  let first = -1;
  let low = -1;
  let high = -1;
  let last = -1;
  const flush = () => {
    if (first === -1) return;
    const picked = [first, low, high, last].sort((a, b) => a - b);
    let previous = -1;
    for (const index of picked) {
      if (index !== previous) result.push(index);
      previous = index;
    }
  };
  for (const index of run) {
    const here = Math.floor(x(index));
    if (here !== column) {
      flush();
      column = here;
      first = low = high = last = index;
      continue;
    }
    last = index;
    const value = y(index);
    if (value > y(low)) low = index;
    if (value < y(high)) high = index;
  }
  flush();
  return result;
}

/** SVG path data: one `M…L…` subpath per run; a run of one sample is drawn as a point-length line. */
export function linePath(
  runs: readonly (readonly number[])[],
  x: (index: number) => number,
  y: (index: number) => number,
): string {
  const fixed = (value: number) => value.toFixed(2);
  return runs
    .map((run) => {
      const points = run.map((i) => `${fixed(x(i))},${fixed(y(i))}`);
      if (points.length === 1)
        points.push(`${fixed(x(run[0] as number) + 0.01)},${points[0]?.split(',')[1] ?? '0'}`);
      return `M${points.join('L')}`;
    })
    .join('');
}

/** The index of the sample closest to `distance` (the distances are sorted). */
export function nearestIndex(distances: readonly number[], distance: number): number {
  if (distances.length === 0) return -1;
  let lo = 0;
  let hi = distances.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((distances[mid] as number) < distance) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && distance - (distances[lo - 1] as number) <= (distances[lo] as number) - distance) {
    return lo - 1;
  }
  return lo;
}

function partOf(parts: readonly ProfilePart[], index: number): ProfilePart | null {
  return parts.find((p) => index >= p.start_index && index <= p.end_index) ?? null;
}

/**
 * The local grade in percent around sample `index`: the slope between the samples `span` steps
 * before and after, kept inside the same part. `null` (unknown) when either elevation is unknown
 * or the sample is in no part.
 */
export function localGrade(
  distances: readonly number[],
  elevations: readonly (number | null)[],
  parts: readonly ProfilePart[],
  index: number,
  span = 2,
): number | null {
  const part = partOf(parts, index);
  if (!part) return null;
  const from = Math.max(part.start_index, index - span);
  const to = Math.min(part.end_index, index + span);
  const e0 = elevations[from];
  const e1 = elevations[to];
  const d0 = distances[from];
  const d1 = distances[to];
  if (e0 == null || e1 == null || d0 === undefined || d1 === undefined || d1 <= d0) return null;
  return ((e1 - e0) / (d1 - d0)) * 100;
}

export interface TableRow {
  distance_m: number;
  elevation_m: number | null;
}

/** One row every `stepM` metres (0, 500, 1000, …) up to the profile length. */
export function tableRows(
  distances: readonly number[],
  elevations: readonly (number | null)[],
  stepM = 500,
): TableRow[] {
  if (distances.length === 0) return [];
  const last = distances[distances.length - 1] as number;
  const rows: TableRow[] = [];
  for (let d = 0; d <= last; d += stepM) {
    const i = nearestIndex(distances, d);
    rows.push({ distance_m: d, elevation_m: elevations[i] ?? null });
  }
  return rows;
}

export interface LabelSlot {
  /** Index of the label in the input list. */
  index: number;
  /** Centre of the label, kept inside `[minX, maxX]`. */
  x: number;
  /** Row of the label: 0 is the top row. */
  row: number;
}

/**
 * Places labels centred on `x` in up to `rows` rows so that no two labels touch. Labels are tried
 * in order of `priority` (highest first); a label that fits in no row is left out.
 */
export function placeLabels(
  labels: readonly { x: number; width: number; priority: number }[],
  bounds: { minX: number; maxX: number },
  rows: number,
  gap = 4,
): LabelSlot[] {
  const taken: { left: number; right: number }[][] = Array.from({ length: rows }, () => []);
  const order = labels
    .map((label, index) => ({ ...label, index }))
    .sort((a, b) => b.priority - a.priority || a.x - b.x);
  const placed: LabelSlot[] = [];
  for (const label of order) {
    const half = label.width / 2;
    const x = Math.min(Math.max(label.x, bounds.minX + half), bounds.maxX - half);
    const left = x - half - gap;
    const right = x + half + gap;
    const row = taken.findIndex((slots) =>
      slots.every((slot) => right <= slot.left || left >= slot.right),
    );
    if (row === -1) continue;
    taken[row]?.push({ left, right });
    placed.push({ index: label.index, x, row });
  }
  return placed;
}

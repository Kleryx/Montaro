/** Most points the planner takes: the „snap to trails” import samples at most this many. */
export const MAX_SNAP_POINTS = 50;

/**
 * Up to `max` positions picked at even index steps along the line, always with its first and last
 * position. A line with `max` positions or fewer comes back whole.
 */
export function sampleUniform(coordinates: readonly number[][], max = MAX_SNAP_POINTS): number[][] {
  if (coordinates.length <= max) return [...coordinates];
  if (max < 2) return coordinates.slice(0, Math.max(max, 0));
  const last = coordinates.length - 1;
  const step = last / (max - 1);
  const sampled: number[][] = [];
  for (let index = 0; index < max; index += 1) {
    const position = coordinates[Math.round(index * step)];
    if (position) sampled.push(position);
  }
  return sampled;
}

/** A file name for the download: the plan name without characters file systems refuse. */
export function gpxFileName(name: string | null, fallback = 'traseu-montaro'): string {
  const cleaned = (name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${cleaned || fallback}.gpx`;
}

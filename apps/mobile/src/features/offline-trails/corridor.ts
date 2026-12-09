/** The map corridor of a trail or plan: ~10 km pieces, each with a bbox widened by 2 km. */
export type Bbox = readonly [number, number, number, number];
/** `[lon, lat]` or `[lon, lat, ele]`. */
export type Position = readonly number[];

export const CHUNK_KM = 10;
export const MARGIN_KM = 2;
export const MIN_ZOOM = 10;
export const MAX_ZOOM = 16;

const EARTH_RADIUS_M = 6_371_008.8;
const KM_PER_DEGREE = 111.32;

function toRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance between two positions, in metres. */
export function distanceM(a: Position, b: Position): number {
  const [lon1, lat1] = [a[0] ?? 0, a[1] ?? 0];
  const [lon2, lat2] = [b[0] ?? 0, b[1] ?? 0];
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total length of a line in metres. */
export function lineLengthM(line: readonly Position[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i += 1) total += distanceM(line[i - 1] as Position, line[i] as Position);
  return total;
}

/** Splits lines (the parts of a trail joined in order) into pieces of at most `chunkKm`. */
export function splitLines(lines: readonly (readonly Position[])[], chunkKm = CHUNK_KM): Position[][] {
  const limit = chunkKm * 1000;
  const chunks: Position[][] = [];
  let current: Position[] = [];
  let currentLength = 0;
  const flush = (): void => {
    if (current.length > 0) chunks.push(current);
    current = [];
    currentLength = 0;
  };
  for (const line of lines) {
    let previous: Position | null = null;
    for (const point of line) {
      if (previous === null) {
        current.push(point);
        previous = point;
        continue;
      }
      let from: Position = previous;
      let remaining = distanceM(from, point);
      while (currentLength + remaining > limit && remaining > 0) {
        const need = limit - currentLength;
        const t = need / remaining;
        const cut: Position = [
          (from[0] ?? 0) + ((point[0] ?? 0) - (from[0] ?? 0)) * t,
          (from[1] ?? 0) + ((point[1] ?? 0) - (from[1] ?? 0)) * t,
        ];
        current.push(cut);
        flush();
        current.push(cut);
        from = cut;
        remaining -= need;
      }
      current.push(point);
      currentLength += remaining;
      previous = point;
    }
  }
  if (current.length > 1 || chunks.length === 0) flush();
  return chunks.filter((chunk) => chunk.length > 0);
}

/** Bounding box of positions, widened by `marginKm` on every side. */
export function paddedBbox(points: readonly Position[], marginKm = MARGIN_KM): Bbox | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const point of points) {
    const lon = point[0];
    const lat = point[1];
    if (lon === undefined || lat === undefined || !Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  if (!Number.isFinite(minLon)) return null;
  const dLat = marginKm / KM_PER_DEGREE;
  const midLat = (minLat + maxLat) / 2;
  const dLon = marginKm / (KM_PER_DEGREE * Math.max(0.1, Math.cos(toRad(midLat))));
  return [minLon - dLon, minLat - dLat, maxLon + dLon, maxLat + dLat];
}

export interface CorridorPack {
  /** `<prefix>-<id>-<n>`, n counted from 1. */
  packName: string;
  bbox: Bbox;
}

/** The map packs that cover a line: one per ~10 km piece, bbox widened by 2 km. */
export function corridorPacks(
  prefix: 'trail' | 'plan',
  id: string,
  lines: readonly (readonly Position[])[],
): CorridorPack[] {
  const packs: CorridorPack[] = [];
  splitLines(lines).forEach((chunk, index) => {
    const bbox = paddedBbox(chunk);
    if (bbox) packs.push({ packName: `${prefix}-${id}-${index + 1}`, bbox });
  });
  return packs;
}

export interface KeyPoints {
  start: readonly [number, number] | null;
  end: readonly [number, number] | null;
  /** The highest vertex that carries an elevation; `null` when no vertex has one. */
  highest: readonly [number, number] | null;
}

/** Start, end and highest point of the lines, the places where emergency landmarks are fetched. */
export function keyPoints(lines: readonly (readonly Position[])[]): KeyPoints {
  const flat = lines.flat();
  const first = flat[0];
  const last = flat[flat.length - 1];
  let highest: readonly [number, number] | null = null;
  let best = -Infinity;
  for (const point of flat) {
    const ele = point[2];
    if (typeof ele === 'number' && Number.isFinite(ele) && ele > best) {
      best = ele;
      highest = [point[0] ?? 0, point[1] ?? 0];
    }
  }
  return {
    start: first ? [first[0] ?? 0, first[1] ?? 0] : null,
    end: last ? [last[0] ?? 0, last[1] ?? 0] : null,
    highest,
  };
}

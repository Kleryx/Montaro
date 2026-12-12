/** The camera path of the 3D trail preview: samples, smoothed bearing, duration. */

export const SAMPLE_STEP_M = 50;
export const FLYOVER_PITCH = 65;
export const FLYOVER_ZOOM = 14;
/** Points in the moving average of the bearing. */
export const BEARING_WINDOW = 9;
/** Short trails: 20 s for every 10 km, at least 15 s. */
export const SECONDS_PER_10_KM = 20;
export const MIN_DURATION_S = 15;
/** Up to this length the duration follows the short-trail rate (45 km, so 90 s). */
export const SHORT_TRAIL_M = 45_000;
/**
 * Beyond `SHORT_TRAIL_M` the camera speed stops growing: the rest of the trail is flown at this
 * speed, so the terrain stays followable and the flight lasts longer instead of rushing.
 */
export const LONG_TRAIL_SPEED_MPS = 300;
/** Playback speeds the user can pick. */
export const FLYOVER_SPEEDS = [1, 2, 4] as const;
export type FlyoverSpeed = (typeof FLYOVER_SPEEDS)[number];

type Position = [number, number];
type Parts = readonly (readonly (readonly number[])[])[];

export interface FlyoverFrame {
  position: Position;
  /** Metres along the trail, gaps not counted. */
  distance: number;
  /** Smoothed bearing, in degrees from north (0–360). */
  bearing: number;
  /** Index of the trail part: the camera jumps, never glides, between parts (over a gap). */
  part: number;
}

export interface FlyoverPath {
  frames: FlyoverFrame[];
  /** Total length of the parts in metres; the gaps between them are skipped. */
  length: number;
}

export interface FlyoverCamera {
  center: Position;
  bearing: number;
  pitch: number;
  zoom: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

function haversine(a: Position, b: Position): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial bearing from `a` to `b`, in degrees from north (0–360). */
export function bearingBetween(a: Position, b: Position): number {
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalize(Math.atan2(y, x) / RAD);
}

function normalize(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/**
 * The centred moving average of `bearings` over `window` points, as a mean of angles (so that
 * 350° and 10° average to 0°, not 180°). The window is cut at the ends.
 */
export function smoothBearings(bearings: readonly number[], window = BEARING_WINDOW): number[] {
  const half = Math.floor(window / 2);
  return bearings.map((_, index) => {
    let sin = 0;
    let cos = 0;
    const from = Math.max(0, index - half);
    const to = Math.min(bearings.length - 1, index + half);
    for (let i = from; i <= to; i += 1) {
      sin += Math.sin((bearings[i] as number) * RAD);
      cos += Math.cos((bearings[i] as number) * RAD);
    }
    return normalize(Math.atan2(sin, cos) / RAD);
  });
}

interface Sample {
  position: Position;
  offset: number;
}

/** Points every `step` metres along one part, with its last point. */
function samplePart(part: Position[], step: number): Sample[] {
  const samples: Sample[] = [{ position: part[0] as Position, offset: 0 }];
  let walked = 0;
  let next = step;
  for (let i = 1; i < part.length; i += 1) {
    const from = part[i - 1] as Position;
    const to = part[i] as Position;
    const segment = haversine(from, to);
    while (segment > 0 && next <= walked + segment) {
      const f = (next - walked) / segment;
      samples.push({
        position: [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f],
        offset: next,
      });
      next += step;
    }
    walked += segment;
  }
  // The end of the part; a tail under one metre moves the last sample there instead.
  const end = { position: part[part.length - 1] as Position, offset: walked };
  const last = samples[samples.length - 1] as Sample;
  if (walked - last.offset >= 1) samples.push(end);
  else if (samples.length > 1) samples[samples.length - 1] = end;
  else samples.push(end);
  return samples;
}

/**
 * Samples the trail every 50 m, part by part. Gaps between parts are skipped: their length is not
 * counted and the camera jumps over them. Parts shorter than one metre are left out.
 */
export function buildFlyoverPath(parts: Parts, step = SAMPLE_STEP_M): FlyoverPath {
  const frames: FlyoverFrame[] = [];
  let length = 0;
  parts.forEach((raw, partIndex) => {
    const part: Position[] = raw
      .filter((coordinate) => coordinate.length >= 2)
      .map((coordinate) => [coordinate[0] as number, coordinate[1] as number]);
    if (part.length < 2) return;
    const samples = samplePart(part, step);
    if (samples.length < 2) return;
    const partLength = (samples[samples.length - 1] as Sample).offset;
    if (partLength < 1) return;
    const rawBearings = samples.map((sample, index) => {
      const next = samples[index + 1];
      const previous = samples[index - 1];
      if (next) return bearingBetween(sample.position, next.position);
      return previous ? bearingBetween(previous.position, sample.position) : 0;
    });
    const bearings = smoothBearings(rawBearings);
    samples.forEach((sample, index) => {
      frames.push({
        position: sample.position,
        distance: length + sample.offset,
        bearing: bearings[index] ?? 0,
        part: partIndex,
      });
    });
    length += partLength;
  });
  return { frames, length };
}

/**
 * The animation length in milliseconds at 1×: 20 s for every 10 km (at least 15 s) up to 45 km;
 * the part of a longer trail beyond that is flown at a fixed speed, so there is no upper limit.
 */
export function flyoverDurationMs(lengthM: number): number {
  const length = Math.max(0, lengthM);
  const shortPart = Math.min(length, SHORT_TRAIL_M);
  const seconds = Math.max(MIN_DURATION_S, (SECONDS_PER_10_KM * shortPart) / 10_000);
  const longPart = Math.max(0, length - SHORT_TRAIL_M);
  return (seconds + longPart / LONG_TRAIL_SPEED_MPS) * 1000;
}

function lerpAngle(a: number, b: number, f: number): number {
  const delta = ((b - a + 540) % 360) - 180;
  return normalize(a + delta * f);
}

/** The camera at `distance` metres along the path: between two samples of the same part. */
export function cameraAt(path: FlyoverPath, distance: number): FlyoverCamera | null {
  const { frames } = path;
  if (frames.length === 0) return null;
  // The last frame at or before `distance` (binary search).
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((frames[middle] as FlyoverFrame).distance <= distance) low = middle;
    else high = middle - 1;
  }
  const here = frames[low] as FlyoverFrame;
  const next = frames[low + 1];
  let center = here.position;
  let bearing = here.bearing;
  if (next && next.part === here.part && next.distance > here.distance) {
    const f = Math.min(
      1,
      Math.max(0, (distance - here.distance) / (next.distance - here.distance)),
    );
    center = [
      here.position[0] + (next.position[0] - here.position[0]) * f,
      here.position[1] + (next.position[1] - here.position[1]) * f,
    ];
    bearing = lerpAngle(here.bearing, next.bearing, f);
  }
  return { center, bearing, pitch: FLYOVER_PITCH, zoom: FLYOVER_ZOOM };
}

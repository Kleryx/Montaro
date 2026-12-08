import type { Photo } from '@/features/trail-photos/api';

import { haversine, totalLength } from './nearest';

type Position = readonly number[];
type Parts = readonly (readonly Position[])[];

const RAD = Math.PI / 180;
const EARTH_M = 6_371_008.8;

/** Photos further than this from the trail line are not placed on the profile. */
export const MAX_PHOTO_OFFSET_M = 50;
/** Photos closer than this share of the trail length are grouped under one thumbnail. */
export const GROUP_SHARE = 0.03;

export interface Projection {
  /** Metres along the forward geometry (parts in order, gaps skipped). */
  distance: number;
  /** Metres between the point and the line. */
  offset: number;
}

/** The closest point of the line to `lngLat`: distance along the trail and distance off it. */
export function projectOnTrail(parts: Parts, lngLat: readonly [number, number]): Projection | null {
  let walked = 0;
  let best: Projection | null = null;
  const cosLat = Math.cos(lngLat[1] * RAD);
  for (const part of parts) {
    for (let i = 1; i < part.length; i += 1) {
      const a = part[i - 1] as Position;
      const b = part[i] as Position;
      const length = haversine(a, b);
      // Local planar projection in metres; fine for segments of tens of metres.
      const ax = (a[0] as number) * RAD * cosLat * EARTH_M;
      const ay = (a[1] as number) * RAD * EARTH_M;
      const dx = (b[0] as number) * RAD * cosLat * EARTH_M - ax;
      const dy = (b[1] as number) * RAD * EARTH_M - ay;
      const px = lngLat[0] * RAD * cosLat * EARTH_M - ax;
      const py = lngLat[1] * RAD * EARTH_M - ay;
      const denom = dx * dx + dy * dy;
      const f = denom === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / denom));
      const offset = Math.hypot(px - f * dx, py - f * dy);
      if (best === null || offset < best.offset) best = { distance: walked + f * length, offset };
      walked += length;
    }
  }
  return best;
}

export interface PlacedPhoto {
  photo: Photo;
  /** Metres from the start of the profile in the chosen direction. */
  distance: number;
}

export interface PhotoGroup {
  /** Photos of the group, ordered along the trail. */
  photos: PlacedPhoto[];
  /** Distance of the first photo of the group, in metres. */
  distance: number;
}

/**
 * Visible photos with an author-attached location within 50 m of the trail, projected onto it
 * and ordered by distance. Photos without a location or without images are never placed.
 */
export function placePhotos(
  photos: readonly Photo[],
  parts: Parts,
  direction: 'forward' | 'reverse',
): { placed: PlacedPhoto[]; length: number } {
  const length = totalLength(parts);
  const placed: PlacedPhoto[] = [];
  for (const photo of photos) {
    if (photo.status !== 'visible' || !photo.urls || !photo.location) continue;
    const projection = projectOnTrail(parts, [photo.location.lon, photo.location.lat]);
    if (!projection || projection.offset > MAX_PHOTO_OFFSET_M) continue;
    const distance = direction === 'reverse' ? length - projection.distance : projection.distance;
    placed.push({ photo, distance });
  }
  placed.sort((a, b) => a.distance - b.distance);
  return { placed, length };
}

/** Groups photos whose distance from the first photo of the group is under 3% of the length. */
export function groupPhotos(placed: readonly PlacedPhoto[], length: number): PhotoGroup[] {
  const groups: PhotoGroup[] = [];
  for (const item of placed) {
    const last = groups[groups.length - 1];
    if (last && item.distance - last.distance < GROUP_SHARE * length) last.photos.push(item);
    else groups.push({ photos: [item], distance: item.distance });
  }
  return groups;
}

import { projectOnTrail } from '@/features/trail-profile/photo-projection';

import { type Photo, photoPosition } from './api';

type Position = readonly number[];
type Parts = readonly (readonly Position[])[];

/**
 * Orders the photos of a trail from its start to its end, by where they were taken. Photos
 * without a position keep their order and go after the others: nothing is guessed for them.
 */
export function orderAlongTrail(photos: readonly Photo[], parts: Parts | undefined): Photo[] {
  if (!parts || parts.length === 0) return [...photos];
  const placed: { photo: Photo; distance: number; index: number }[] = [];
  const rest: Photo[] = [];
  photos.forEach((photo, index) => {
    const position = photoPosition(photo);
    const projection = position ? projectOnTrail(parts, [position.lon, position.lat]) : null;
    if (projection) placed.push({ photo, distance: projection.distance, index });
    else rest.push(photo);
  });
  placed.sort((a, b) => a.distance - b.distance || a.index - b.index);
  return [...placed.map((item) => item.photo), ...rest];
}

'use client';

import { useContext } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { TrailPageContext } from '@/features/trail-page/context';

import { DaylightPanel } from './DaylightPanel';

/** The start point (`[lon, lat]`) of a trail, or `null` when it is unknown. */
function startOf(trail: TrailDetail): { lat: number; lon: number } | null {
  const coordinates = trail.start?.coordinates;
  if (!Array.isArray(coordinates)) return null;
  const [lon, lat] = coordinates;
  return typeof lon === 'number' && typeof lat === 'number' ? { lat, lon } : null;
}

/** Slot of the trail page: daylight against the estimated finish, in the shown direction. */
export function DaylightSection({ trail }: { trail: TrailDetail }) {
  const direction = useContext(TrailPageContext)?.direction ?? 'forward';
  const start = startOf(trail);
  const durationS = direction === 'reverse' ? trail.duration_reverse_s : trail.duration_s;
  return (
    <DaylightPanel
      defaultOffsetDays={0}
      lat={start?.lat ?? null}
      lon={start?.lon ?? null}
      durationS={durationS}
    />
  );
}

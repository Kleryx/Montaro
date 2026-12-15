'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo } from 'react';

import { ElevationProfile } from '@/features/elevation-profile';
import { useMapHover } from '@/features/map';
import type { TrailDetail } from '@/features/trail-page/api';
import { useTrailPage } from '@/features/trail-page/context';
import { ApiError } from '@/lib/api';

import { fetchProfile, profileKey } from './api';
import { ProfilePhotos } from './ProfilePhotos';
import { ProfilePois } from './ProfilePois';
import { nearestDistanceAlong } from './nearest';

/** The id of the line layer drawn by `TrailMap` (source id + `-line`). */
export const TRAIL_LINE_LAYER = 'trail-page-line-line';

/**
 * Moves the profile cursor while the pointer is over the trail line on the map. It must be
 * rendered inside `MapView` (for example from `TrailMap`); `ProfileSection` cannot, because it
 * sits outside the map.
 */
export function ProfileMapHover({ trail }: { trail: TrailDetail }) {
  const { highlightDistance } = useTrailPage();
  // The same array every render, so the segment lengths are computed once (see `nearest.ts`).
  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);
  useMapHover([TRAIL_LINE_LAYER], (event) => {
    if (!event) {
      highlightDistance(null);
      return;
    }
    highlightDistance(nearestDistanceAlong(parts, [event.lngLat.lng, event.lngLat.lat]));
  });
  return null;
}

/** The elevation profile of the trail, in the chosen direction, linked to the map marker. */
export function ProfileSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-profile');
  const { direction, highlightDistance, highlightedDistance } = useTrailPage();
  const query = useQuery({
    queryKey: profileKey(trail.slug, direction),
    queryFn: ({ signal }) => fetchProfile(trail.slug, direction, signal),
    retry: false,
  });
  // Only a profile for the chosen direction is drawn: never the one of the other direction.
  const profile = query.data?.direction === direction ? query.data : undefined;
  const total = profile?.distances_m.at(-1) ?? 0;

  // The page context holds metres along the forward geometry (what the map marker uses); the
  // reverse profile counts from the other end.
  const isReverse = direction === 'reverse';
  const cursor =
    highlightedDistance === null
      ? null
      : Math.min(total, Math.max(0, isReverse ? total - highlightedDistance : highlightedDistance));
  const onCursorChange = useCallback(
    (distance: number | null) =>
      highlightDistance(distance === null ? null : isReverse ? total - distance : distance),
    [highlightDistance, isReverse, total],
  );

  let body;
  if (profile) {
    body = (
      <div className="flex flex-col gap-1">
        <ProfilePhotos trail={trail} direction={direction} />
        <ProfilePois trail={trail} total={total} />
        <ElevationProfile
          key={`${trail.slug}-${direction}`}
          distances={profile.distances_m}
          elevations={profile.elevations_m}
          parts={profile.parts}
          steepest={profile.steepest}
          cursor={cursor}
          onCursorChange={onCursorChange}
        />
      </div>
    );
  } else if (query.error instanceof ApiError && query.error.code === 'profile_not_ready') {
    body = <p>{t('notReady')}</p>;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <Callout variant="critical" title={t('error')} />
        <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
      </div>
    );
  } else {
    body = (
      <p role="status" className="text-text-muted">
        {t('loading')}
      </p>
    );
  }

  return (
    <section aria-labelledby="trail-profile-title" className="flex flex-col gap-3">
      <h2 id="trail-profile-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      {body}
    </section>
  );
}

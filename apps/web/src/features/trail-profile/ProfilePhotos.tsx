'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { fetchPhotos, photosKey } from '@/features/trail-photos/api';
import { photoDescription } from '@/features/trail-photos/PhotoImage';
import { PhotoLightbox } from '@/features/trail-photos/PhotoLightbox';
import type { TrailDetail } from '@/features/trail-page/api';
import type { Direction } from '@/features/trail-page/context';

import { groupPhotos, placePhotos } from './photo-projection';

// The chart draws its plot area between these margins of its 640 px wide viewBox.
const LEFT_SHARE = (56 / 640) * 100;
const RIGHT_SHARE = (14 / 640) * 100;

/**
 * Thumbnails of the trail's georeferenced photos, above the profile at their kilometre. Only
 * visible photos whose author attached a location within 50 m of the trail are placed.
 */
export function ProfilePhotos({ trail, direction }: { trail: TrailDetail; direction: Direction }) {
  const t = useTranslations('trail-profile');
  const tPhotos = useTranslations('photos');
  const format = useFormatter();
  const [openId, setOpenId] = useState<string | null>(null);
  const parts = trail.geometry?.coordinates;

  const query = useInfiniteQuery({
    queryKey: photosKey('trail', trail.id),
    queryFn: ({ pageParam, signal }) => fetchPhotos('trail', trail.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled: parts !== undefined,
    retry: false,
  });

  const items = query.data?.pages.flatMap((page) => page.items);
  const { groups, ordered, length } = useMemo(() => {
    if (!parts || !items) return { groups: [], ordered: [], length: 0 };
    const { placed, length: total } = placePhotos(items, parts, direction);
    return {
      groups: groupPhotos(placed, total),
      ordered: placed.map((item) => item.photo),
      length: total,
    };
  }, [parts, items, direction]);

  if (groups.length === 0 || length === 0) return null;

  const km = (metres: number) => format.number(metres / 1000, { maximumFractionDigits: 1 });

  return (
    <>
      <ul
        aria-label={t('photosLabel')}
        className="relative m-0 h-14 list-none p-0"
        style={{ marginLeft: `${LEFT_SHARE}%`, marginRight: `${RIGHT_SHARE}%` }}
        data-testid="profile-photos"
      >
        {groups.map((group) => {
          const first = group.photos[0];
          if (!first) return null;
          const description = photoDescription(first.photo, tPhotos('gallery.noDescription'));
          const label =
            group.photos.length === 1
              ? t('photoAt', { km: km(group.distance), alt: description })
              : t('photoGroupAt', {
                  count: group.photos.length,
                  km: km(group.distance),
                  alt: description,
                });
          return (
            <li
              key={first.photo.id}
              className="absolute top-0"
              style={{
                left: `${Math.min(100, (group.distance / length) * 100)}%`,
                transform: 'translateX(-50%)',
              }}
            >
              <button
                type="button"
                aria-label={label}
                onClick={() => setOpenId(first.photo.id)}
                className="relative block size-11 overflow-hidden rounded-md border-2 border-border-strong bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <img
                  src={first.photo.urls?.thumb_400}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
                {group.photos.length > 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 end-0 rounded-tl-md bg-surface px-1 text-xs font-semibold text-text"
                  >
                    {group.photos.length}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      <PhotoLightbox
        photos={ordered}
        initialPhotoId={openId}
        onIndexChange={(index) => {
          if (index === null) setOpenId(null);
        }}
      />
    </>
  );
}

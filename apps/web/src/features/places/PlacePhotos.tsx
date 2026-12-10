'use client';

import { useTranslations } from 'next-intl';

import { PhotoGallery } from '@/features/trail-photos/PhotoGallery';

/**
 * The photos of a place (peak, hut, lake…) (#749). The section is not shown while the place has no
 * photo, so nothing is promised that does not exist. Author and licence are behind each photo's "i".
 */
export function PlacePhotos({ placeId, name }: { placeId: string; name: string }) {
  const t = useTranslations('photos');
  return (
    <PhotoGallery
      targetType="poi"
      targetId={placeId}
      headingId="place-photos-title"
      fallbackAlt={t('gallery.placeAlt', { name })}
      hideWhenEmpty
    />
  );
}

'use client';

import { useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';

import { PhotoGallery } from './PhotoGallery';
import { PhotoLightbox } from './PhotoLightbox';

export { PhotoLightbox };

/** The trail page's photos: gallery from the start to the end of the trail, viewer and "Add photos". */
export function PhotosSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('photos');
  return (
    <PhotoGallery
      targetType="trail"
      targetId={trail.id}
      headingId="trail-photos-title"
      fallbackAlt={t('gallery.noDescription')}
      trailParts={trail.geometry?.coordinates}
      canAdd
    />
  );
}

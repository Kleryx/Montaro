'use client';

import { useTranslations } from 'next-intl';

import type { Photo } from './api';

/** Alternative text: the author's text, else the caption, else a neutral description. */
export function photoDescription(photo: Photo, fallback: string): string {
  return photo.alt_text || photo.caption || fallback;
}

/** `<img srcset>` over the three sizes the API gives (no `next/image`). */
export function PhotoImage({
  photo,
  sizes,
  className,
}: {
  photo: Photo;
  sizes: string;
  className?: string;
}) {
  const t = useTranslations('photos');
  if (!photo.urls) {
    return (
      <div
        className={`flex aspect-[4/3] items-center justify-center bg-surface-muted p-2 text-center text-sm text-text-muted ${className ?? ''}`}
      >
        {t('gallery.unavailable')}
      </div>
    );
  }
  const { thumb_400, medium_1024, large_2048 } = photo.urls;
  return (
    <img
      src={medium_1024}
      srcSet={`${thumb_400} 400w, ${medium_1024} 1024w, ${large_2048} 2048w`}
      sizes={sizes}
      alt={photoDescription(photo, t('gallery.noDescription'))}
      loading="lazy"
      className={className}
    />
  );
}

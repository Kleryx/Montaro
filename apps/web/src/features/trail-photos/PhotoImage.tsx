'use client';

import Image from 'next/image';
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

export type PhotoVariant = 'thumb' | 'medium' | 'large';

/**
 * A photo through `next/image` (#749): lazy, with `sizes` so the browser picks the width it needs.
 * The original it starts from is the size that suits the use: 400 px for thumbnails, 1024 px for
 * the page, 2048 px for the viewer. `className` sets the box (aspect ratio, width); the image fills it.
 * The credit "i" is not inside: put `PhotoCredit` next to it, in a `relative` box.
 */
export function FramedPhoto({
  photo,
  sizes,
  variant = 'medium',
  fit = 'cover',
  priority = false,
  fallbackAlt,
  className,
}: {
  photo: Photo;
  sizes: string;
  variant?: PhotoVariant;
  fit?: 'cover' | 'contain';
  priority?: boolean;
  /** Alternative text when the photo has neither alt text nor caption. */
  fallbackAlt?: string;
  className?: string;
}) {
  const t = useTranslations('photos');
  if (!photo.urls) {
    return (
      <div
        className={`flex items-center justify-center bg-surface-muted p-2 text-center text-sm text-text-muted ${className ?? ''}`}
      >
        {t('gallery.unavailable')}
      </div>
    );
  }
  const src =
    variant === 'thumb'
      ? photo.urls.thumb_400
      : variant === 'large'
        ? photo.urls.large_2048
        : photo.urls.medium_1024;
  return (
    <div className={`relative overflow-hidden bg-surface-muted ${className ?? ''}`}>
      <Image
        src={src}
        alt={photoDescription(photo, fallbackAlt ?? t('gallery.noDescription'))}
        fill
        sizes={sizes}
        priority={priority}
        loading={priority ? undefined : 'lazy'}
        className={fit === 'contain' ? 'object-contain' : 'object-cover'}
      />
    </div>
  );
}

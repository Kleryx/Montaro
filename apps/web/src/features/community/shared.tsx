'use client';

import { useFormatter, useNow, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Photo } from '@/features/trail-photos/api';
import { Link } from '@/i18n/navigation';

import type { Author, Place, PostPhoto } from './schemas';
import { avatarUrl } from '@/features/account/avatars';

/** The lightbox of the trail photos takes its own `Photo`; a community photo has no position or credit. */
export function toLightboxPhoto(photo: PostPhoto, author: Author): Photo {
  return {
    id: photo.id,
    status: photo.status,
    urls: photo.urls,
    caption: photo.caption,
    alt_text: photo.alt_text,
    author: { id: author.id, display_name: author.display_name },
    location: null,
    taken_at: null,
    created_at: photo.created_at,
    credit: null,
  };
}

/**
 * The round avatar of the whole community: the picture when there is one, else the first letter of
 * the name. A picture that cannot be loaded also falls back to the letter.
 */
export function Avatar({
  author,
  size = 40,
  ring = false,
}: {
  author: Pick<Author, 'display_name' | 'avatar'>;
  size?: number;
  /** A thin ring around the picture. */
  ring?: boolean;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = author.avatar ? avatarUrl(author.avatar) : null;
  const initial = Array.from(author.display_name.trim())[0]?.toUpperCase() ?? '?';
  const ringClass = ring ? 'community-avatar-ring' : '';
  return src && src !== broken ? (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setBroken(src)}
      className={`shrink-0 rounded-full bg-surface-muted object-cover ${ringClass}`}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand ${ringClass}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initial}
    </span>
  );
}

/** "3 hours ago" in the active language, as a `<time>` with the exact date in its title. */
export function When({ iso }: { iso: string }) {
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <time
      dateTime={iso}
      title={format.dateTime(date, { dateStyle: 'medium', timeStyle: 'short' })}
      suppressHydrationWarning
    >
      {format.relativeTime(date, now)}
    </time>
  );
}

/** Where a place leads. A trail is opened by its slug, which a photo's place does not carry. */
export function placeHref(place: Pick<Place, 'kind' | 'id'>, slug?: string | null): string | null {
  if (place.kind === 'trail') return slug ? `/trails/${encodeURIComponent(slug)}` : null;
  return `/places/${encodeURIComponent(place.id)}`;
}

/** The place a photo is about, shown under it with a link when there is somewhere to go. */
export function PlaceLine({ place, slug }: { place: Place; slug?: string | null }) {
  const t = useTranslations('community');
  const href = placeHref(place, slug);
  const name = place.name ?? t('unknown');
  const body = (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
      <span className="sr-only">{t(`place.${place.kind}`)}: </span>
      <span className="truncate">{name}</span>
    </>
  );
  return href ? (
    <Link
      href={href}
      className="inline-flex max-w-full items-center gap-1 text-sm font-medium text-brand underline-offset-2 hover:underline"
    >
      {body}
    </Link>
  ) : (
    <span className="inline-flex max-w-full items-center gap-1 text-sm text-text-muted">
      {body}
    </span>
  );
}

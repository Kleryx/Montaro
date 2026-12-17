'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { fetchTrail, trailKey } from '@/features/trail-page/api';
import { formatDurationRange } from '@/features/trail-page/format';
import { fetchPlace, placeKey } from '@/features/places/client';
import { iconPath, isPlaceCategory } from '@/features/places/categories';
import { formatLength } from '@/features/search/hit';
import { Link } from '@/i18n/navigation';

import type { Attachment } from './api';

const CARD =
  'mt-ease flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-text shadow-card';
const LINK =
  'hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function Facts({ items }: { items: { key: string; label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-1 text-sm">
      {items.map((item) => (
        <div key={item.key} className="min-w-0">
          <dt className="text-xs text-text-muted">{item.label}</dt>
          <dd className="truncate font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A trail shared in a chat: the picture, the name and the main numbers. Missing numbers read "unknown". */
export function TrailShareCard({ attachment }: { attachment: Attachment }) {
  const t = useTranslations('community-messages');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  const slug = attachment.slug ?? '';
  const trail = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    enabled: slug !== '',
    staleTime: 5 * 60_000,
  });
  const { data, isError } = trail;
  const name = data?.name ?? attachment.name ?? t('unknown');
  const unknown = <UnknownValue label={t('unknown')} />;
  const photo = data?.cover?.urls.thumb_400 ?? attachment.thumb_url;
  const number = (value: number, options: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const marking = data?.marking ?? null;

  const picture = photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- a thumbnail from the media bucket
    <img
      src={photo}
      alt={data?.cover?.alt_text ?? name}
      loading="lazy"
      className="h-32 w-full object-cover"
    />
  ) : slug !== '' ? (
    <TrailMapCover {...(data ? { trail: data } : {})} slug={slug} name={name} size="thumb" className="h-32 w-full" />
  ) : null;

  const body = (
    <>
      {picture}
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-start gap-2">
          {marking ? (
            <MarkingBadge
              size="md"
              marking={marking}
              label={markingLabel(marking, locale)}
              showLabel={false}
            />
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block text-xs uppercase tracking-wide text-text-muted">
              {t('attachment.trail')}
            </span>
            <span className="line-clamp-2 leading-snug font-bold">{name}</span>
          </span>
        </div>
        {isError ? (
          <p className="text-sm text-text-muted">{t('attachment.loadFailed')}</p>
        ) : (
          <Facts
            items={[
              {
                key: 'length',
                label: t('attachment.details.length'),
                value:
                  data?.length_m == null ? unknown : formatLength(data.length_m, number),
              },
              {
                key: 'ascent',
                label: t('attachment.details.ascent'),
                value:
                  data?.ascent_m == null
                    ? unknown
                    : t('attachment.details.ascentValue', {
                        value: format.number(Math.round(data.ascent_m)),
                      }),
              },
              {
                key: 'duration',
                label: t('attachment.details.duration'),
                value: data?.duration_s == null ? unknown : formatDurationRange(data.duration_s),
              },
            ]}
          />
        )}
      </div>
    </>
  );
  return slug !== '' ? (
    <Link href={`/trails/${encodeURIComponent(slug)}`} className={`${CARD} ${LINK}`}>
      {body}
    </Link>
  ) : (
    <div className={CARD}>{body}</div>
  );
}

/** A peak (or any other place) shared as a link: the name, the type and the elevation. */
export function PlaceShareCard({ id }: { id: string }) {
  const t = useTranslations('community-messages');
  const tp = useTranslations('places');
  const format = useFormatter();
  const place = useQuery({
    queryKey: placeKey(id),
    queryFn: ({ signal }) => fetchPlace(id, signal),
    staleTime: 5 * 60_000,
  });
  const { data, isError } = place;
  const unknown = <UnknownValue label={t('unknown')} />;
  const category = data ? (isPlaceCategory(data.category) ? tp(`category.${data.category}`) : null) : null;
  const body = (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-brand"
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            <path d={iconPath(data?.category ?? 'peak')} />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs uppercase tracking-wide text-text-muted">
            {category ?? t('attachment.place')}
          </span>
          <span className="line-clamp-2 leading-snug font-bold">
            {data ? (data.name ?? tp('unnamed')) : t('attachment.place')}
          </span>
        </span>
      </div>
      {isError ? (
        <p className="text-sm text-text-muted">{t('attachment.loadFailed')}</p>
      ) : (
        <Facts
          items={[
            {
              key: 'elevation',
              label: t('attachment.details.elevation'),
              value:
                data?.ele_m == null
                  ? unknown
                  : t('attachment.details.elevationValue', {
                      value: format.number(Math.round(data.ele_m)),
                    }),
            },
            {
              key: 'category',
              label: t('attachment.details.category'),
              value: category ?? unknown,
            },
          ]}
        />
      )}
    </div>
  );
  return (
    <Link href={`/places/${encodeURIComponent(id)}`} className={`${CARD} ${LINK}`}>
      {body}
    </Link>
  );
}

/** A photo shared in a chat: a larger picture in a framed card. */
export function PhotoShareCard({ attachment }: { attachment: Attachment }) {
  const t = useTranslations('community-messages');
  if (!attachment.thumb_url) return null;
  return (
    <figure className={CARD}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a thumbnail from the media bucket */}
      <img
        src={attachment.thumb_url}
        alt={attachment.name ?? t('attachment.photo')}
        loading="lazy"
        className="max-h-64 w-full object-cover"
      />
      <figcaption className="p-2 text-sm">
        <span className="block text-xs uppercase tracking-wide text-text-muted">
          {t('attachment.photo')}
        </span>
        {attachment.name ? <span className="block truncate font-semibold">{attachment.name}</span> : null}
      </figcaption>
    </figure>
  );
}

const PLACE_LINK = /(?:^|\n)[^\n]*?(?:https?:\/\/[^\s/]+)?\/(?:[a-z]{2}\/)?places\/([^\s/?#]+)[^\s]*\s*$/;

/**
 * A peak or other place sent from "Share" is a line "Name: https://…/places/<id>" at the end of
 * the text. Returns the text without that line, and the place id, so the chat can show a card.
 */
export function splitPlaceLink(text: string): { text: string; placeId: string | null } {
  const match = PLACE_LINK.exec(text);
  if (!match) return { text, placeId: null };
  let id: string;
  try {
    id = decodeURIComponent(match[1] ?? '');
  } catch {
    return { text, placeId: null };
  }
  if (id === '') return { text, placeId: null };
  return { text: text.slice(0, match.index).trimEnd(), placeId: id };
}

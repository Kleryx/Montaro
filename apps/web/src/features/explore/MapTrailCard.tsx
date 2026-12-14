'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { fetchProfile, profileKey, type TrailProfile } from '@/features/trail-profile/api';
import { Link } from '@/i18n/navigation';

import type { TrailSummary } from './api';
import { AscentIcon, ClockIcon, EffortDot, RouteIcon, useTrailTitle } from './TrailCard';

/**
 * The trail on the map card (#1069 follow-up): the cover photo large on the left (the trail's map
 * when it has no photo), the whole name, the marking and area, the known figures and a small
 * elevation profile. Missing figures are left out and named on one "…: unknown" line, never 0.
 */
export function MapTrailCard({
  trail,
  name,
  error,
  header,
  footer,
}: {
  trail: TrailSummary | null;
  /** The name on the map tile, shown while the details load. */
  name: string;
  error: boolean;
  /** The card's label and close button, above the details, next to the photo. */
  header: ReactNode;
  /** The open button, under the details, next to the photo. */
  footer: ReactNode;
}) {
  return trail ? (
    <LoadedCard trail={trail} header={header} footer={footer} />
  ) : (
    <PlaceholderCard name={name} error={error} header={header} footer={footer} />
  );
}

type Slots = { header: ReactNode; footer: ReactNode };

const PHOTO = 'block w-[42%] shrink-0 self-stretch overflow-hidden rounded-md bg-surface-muted';
const PROFILE_BOX = 'mt-1 h-[58px]';

/** The same layout as the loaded card, with grey bars where the details will be: no jump. */
function PlaceholderCard({ name, error, header, footer }: { name: string; error: boolean } & Slots) {
  const t = useTranslations('explore');
  const bar = 'rounded bg-surface-muted';
  return (
    <article className="flex gap-3" aria-busy={!error}>
      <div className={`${PHOTO} min-h-48 ${error ? '' : 'animate-pulse'}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {header}
        <h3 className="text-base leading-snug font-bold">{name}</h3>
        {error ? (
          <p role="alert" className="text-sm text-critical-text">
            {t('preview.error')}
          </p>
        ) : (
          <div className="flex animate-pulse flex-col gap-1.5" role="status">
            <span className="sr-only">{t('preview.loading')}</span>
            <div className={`${bar} h-5 w-32`} />
            <div className={`${bar} h-5 w-56`} />
            <div className={`${bar} ${PROFILE_BOX}`} />
          </div>
        )}
        <div className="mt-auto pt-1">{footer}</div>
      </div>
    </article>
  );
}

function LoadedCard({ trail, header, footer }: { trail: TrailSummary } & Slots) {
  const t = useTranslations('explore');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const title = useTrailTitle()(trail);
  const cover = trail.cover ?? null;
  const areaName = trail.areas.find((area) => area.name)?.name ?? null;
  const subtitle = [markingLabel(trail.marking ?? null, locale), areaName].filter(Boolean).join(' · ');

  const length =
    trail.length_m === null
      ? null
      : Math.round(trail.length_m) < 1000
        ? t('card.lengthM', { value: format.number(Math.round(trail.length_m)) })
        : t('card.lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });
  const ascent =
    trail.ascent_m === null
      ? null
      : t('card.ascentValue', { value: format.number(Math.round(trail.ascent_m)) });
  let duration: string | null = null;
  if (trail.duration_s !== null) {
    const minutes = Math.max(1, Math.round(trail.duration_s / 60));
    const hours = Math.floor(minutes / 60);
    duration =
      hours > 0 && minutes % 60 === 0
        ? t('card.durationHours', { hours })
        : t('card.durationValue', { hours, minutes: minutes % 60 });
  }
  const effort =
    trail.effort !== null && trail.effort >= 1 && trail.effort <= 4
      ? t(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
      : null;

  const figures = [
    length ? { key: 'length', label: t('card.length'), value: length, icon: <RouteIcon /> } : null,
    ascent ? { key: 'ascent', label: t('card.ascent'), value: ascent, icon: <AscentIcon /> } : null,
    duration
      ? { key: 'duration', label: t('card.duration'), value: duration, icon: <ClockIcon /> }
      : null,
    effort
      ? {
          key: 'effort',
          label: t('card.effort'),
          value: effort,
          icon: <EffortDot level={trail.effort ?? 1} />,
        }
      : null,
  ].filter((item) => item !== null);
  const missing = (
    [
      length === null ? 'length' : null,
      ascent === null ? 'ascent' : null,
      duration === null ? 'duration' : null,
      effort === null ? 'effort' : null,
    ] as const
  ).filter((key) => key !== null);

  // About 5 KB compressed; the trail page asks for the same query, so it is reused there.
  const profile = useQuery({
    queryKey: profileKey(trail.slug, 'forward'),
    queryFn: ({ signal }) => fetchProfile(trail.slug, 'forward', signal),
    staleTime: 5 * 60_000,
  });

  return (
    <article className="flex gap-3">
      <Link
        href={`/trails/${encodeURIComponent(trail.slug)}`}
        tabIndex={-1}
        aria-hidden="true"
        className={`${PHOTO} min-h-48`}
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage
          <img
            // The 400 px size is a strip for wide photos (often under 100 px tall), blurry at the
            // card's height: the 1024 px one stays sharp.
            src={cover.urls.medium_1024}
            alt=""
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <TrailMapCover slug={trail.slug} name={trail.name} size="thumb" />
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {header}
        <h3 className="text-base leading-snug font-bold">{title}</h3>
        {subtitle ? <p className="text-sm text-text-muted">{subtitle}</p> : null}
        {figures.length ? (
          <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm font-medium tabular-nums">
            {figures.map((item) => (
              <div key={item.key} className="inline-flex items-center gap-1">
                <dt className="sr-only">{item.label}</dt>
                {item.icon}
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {missing.length ? (
          <p className="text-xs text-text-muted">
            {capitalize(
              t('card.unknownGroup', {
                fields: format.list(missing.map((key) => t(`card.fields.${key}`))),
              }),
            )}
          </p>
        ) : null}
        <div className={PROFILE_BOX}>
          {profile.data ? (
            <ProfileSpark profile={profile.data} label={t('preview.profile')} />
          ) : profile.isError ? (
            <UnknownProfile />
          ) : (
            <div className="size-full animate-pulse rounded bg-surface-muted" />
          )}
        </div>
        <div className="mt-auto pt-1">{footer}</div>
      </div>
    </article>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const SPARK_W = 200;
const SPARK_H = 40;

/** A small filled elevation line, with the lowest and highest point; gaps stay gaps. */
function ProfileSpark({ profile, label }: { profile: TrailProfile; label: string }) {
  const format = useFormatter();
  const known = profile.elevations_m.filter((value): value is number => value !== null);
  const total = profile.distances_m.at(-1) ?? 0;
  if (known.length < 2 || total <= 0) {
    return <UnknownProfile />;
  }
  const low = Math.min(...known);
  const high = Math.max(...known);
  const span = Math.max(high - low, 1);
  // At most ~100 points: enough for a 200 px line.
  const step = Math.max(1, Math.floor(profile.elevations_m.length / 100));
  const x = (d: number) => (d / total) * SPARK_W;
  const y = (e: number) => SPARK_H - 2 - ((e - low) / span) * (SPARK_H - 4);
  const runs: string[] = [];
  let current: string[] = [];
  profile.elevations_m.forEach((e, i) => {
    if (i % step !== 0 && i !== profile.elevations_m.length - 1) return;
    const d = profile.distances_m[i] ?? 0;
    if (e === null) {
      if (current.length > 1) runs.push(current.join(' '));
      current = [];
      return;
    }
    current.push(`${x(d).toFixed(1)},${y(e).toFixed(1)}`);
  });
  if (current.length > 1) runs.push(current.join(' '));
  return (
    <figure className="flex flex-col gap-0.5">
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        preserveAspectRatio="none"
        className="h-10 w-full text-brand"
        role="img"
        aria-label={label}
      >
        {runs.map((points, i) => {
          const first = points.split(' ')[0]?.split(',')[0] ?? '0';
          const last = points.split(' ').at(-1)?.split(',')[0] ?? '0';
          return (
            <g key={i}>
              <polygon
                points={`${first},${SPARK_H} ${points} ${last},${SPARK_H}`}
                fill="currentColor"
                opacity={0.15}
              />
              <polyline
                points={points}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </g>
          );
        })}
      </svg>
      <figcaption className="flex justify-between text-xs text-text-muted tabular-nums">
        <span>{format.number(Math.round(low))} m</span>
        <span>{format.number(Math.round(high))} m</span>
      </figcaption>
    </figure>
  );
}

function UnknownProfile() {
  const t = useTranslations('explore');
  return <p className="text-xs text-text-muted">{t('preview.profileUnknown')}</p>;
}

'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';

import { fetchSimilar, similarKey } from './api';

/** The similar trails. Nothing is shown while loading or when the list is empty. */
export function SimilarTrails({ slug }: { slug: string }) {
  const t = useTranslations('trail-similar');
  const query = useQuery({
    queryKey: similarKey(slug),
    queryFn: ({ signal }) => fetchSimilar(slug, signal),
  });

  if (query.isError) {
    return (
      <section aria-labelledby="trail-similar-title" className="flex flex-col gap-2">
        <h2 id="trail-similar-title" className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p role="alert">{t('error')}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-11 min-w-11 self-start rounded-md border border-border px-4 font-medium"
        >
          {t('retry')}
        </button>
      </section>
    );
  }
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="trail-similar-title" className="flex flex-col gap-2">
      <h2 id="trail-similar-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('description')}</p>
      <ul aria-label={t('listLabel')} className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <SimilarCard key={item.id} trail={item} />
        ))}
      </ul>
    </section>
  );
}

function SimilarCard({ trail }: { trail: TrailSummary }) {
  const t = useTranslations('trail-similar');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const unknown = <UnknownValue label={t('unknown')} />;

  let length: ReactNode = unknown;
  if (trail.length_m !== null) {
    length =
      Math.round(trail.length_m) < 1000
        ? t('lengthM', { value: format.number(Math.round(trail.length_m)) })
        : t('lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });
  }
  const ascent =
    trail.ascent_m === null
      ? unknown
      : t('ascentValue', { value: format.number(Math.round(trail.ascent_m)) });
  let duration: ReactNode = unknown;
  if (trail.duration_s !== null) {
    const minutes = Math.max(1, Math.round(trail.duration_s / 60));
    const hours = Math.floor(minutes / 60);
    duration =
      hours > 0 && minutes % 60 === 0
        ? t('durationHours', { hours })
        : t('durationValue', { hours, minutes: minutes % 60 });
  }
  const areaName = trail.areas.find((area) => area.name)?.name;
  const marking = trail.marking ?? null;

  return (
    <li className="list-none">
      {/* The whole card is the link (the overlay of the title): it lifts and casts a shadow on hover. */}
      <article className="group relative flex h-full cursor-pointer flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text transition hover:border-text-muted hover:shadow-raised motion-safe:hover:-translate-y-0.5">
        <h3 className="text-base font-semibold">
          <Link
            href={`/trails/${encodeURIComponent(trail.slug)}`}
            className="inline-flex min-h-11 cursor-pointer items-center underline-offset-4 group-hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand after:absolute after:inset-0"
          >
            {trail.name}
          </Link>
        </h3>
        <MarkingBadge
          size="sm"
          marking={marking}
          label={markingLabel(marking, locale)}
          className="min-w-0"
        />
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <Stat label={t('length')}>{length}</Stat>
          <Stat label={t('ascent')}>{ascent}</Stat>
          <Stat label={t('duration')}>{duration}</Stat>
          <Stat label={t('area')}>{areaName ?? unknown}</Stat>
        </dl>
      </article>
    </li>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-text-muted">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

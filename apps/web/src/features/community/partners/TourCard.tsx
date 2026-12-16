'use client';

import { Badge, Button } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { Tour } from './schemas';

const MAX_DOTS = 12;

/** The places as dots: filled for the ones taken, hollow for the ones left. Decorative; the text says it. */
export function SpotDots({ left, total }: { left: number; total: number }) {
  if (total <= 0 || total > MAX_DOTS) return null;
  const taken = Math.max(0, Math.min(total, total - left));
  return (
    <span aria-hidden="true" className="flex flex-wrap gap-1.5">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={`size-2.5 rounded-full border-[1.5px] border-brand ${index < taken ? 'bg-brand' : ''}`}
        />
      ))}
    </span>
  );
}

/** One tour in the list: trail, day, level and the places left. No ranking, no score. */
export function TourCard({ tour, onOpen }: { tour: Tour; onOpen: (id: string) => void }) {
  const t = useTranslations('community-partners');
  const format = useFormatter();
  const day = new Date(`${tour.day}T00:00:00Z`);
  const state = tour.status === 'cancelled' ? 'cancelled' : tour.closed_to_requests ? 'closed' : 'open';
  return (
    <li className="list-none">
      <article className="community-rise mt-ease flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4 text-text shadow-card hover:shadow-raised">
        <header className="flex flex-wrap items-center gap-2">
          <Badge tone={state === 'open' ? 'brand' : 'neutral'}>{t(`state.${state}`)}</Badge>
          <Badge>{t(`level.${tour.level}`)}</Badge>
          {tour.is_participant && !tour.is_author ? <Badge tone="accent">{t('state.going')}</Badge> : null}
        </header>
        <h3 className="text-lg font-semibold leading-snug">{tour.trail.name ?? t('unknown')}</h3>
        <p className="text-sm">
          <time dateTime={tour.day}>
            {format.dateTime(day, { dateStyle: 'full', timeZone: 'UTC' })}
          </time>
          {' · '}
          {t('spotsLeft', { left: tour.spots_left, total: tour.spots })}
        </p>
        <SpotDots left={tour.spots_left} total={tour.spots} />
        {tour.text ? <p className="line-clamp-3 whitespace-pre-line text-sm">{tour.text}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-muted">
            {t('by', { name: tour.author.display_name || t('unknown') })}
          </p>
          <Button variant="secondary" className="mt-0.5" onClick={() => onOpen(tour.id)}>
            {t('open')}
          </Button>
        </div>
      </article>
    </li>
  );
}

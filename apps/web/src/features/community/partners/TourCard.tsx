'use client';

import { Badge, Button } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { Tour } from './schemas';

/** One tour in the list: trail, day, level and the places left. No ranking, no score. */
export function TourCard({ tour, onOpen }: { tour: Tour; onOpen: (id: string) => void }) {
  const t = useTranslations('community-partners');
  const format = useFormatter();
  const day = new Date(`${tour.day}T00:00:00Z`);
  const state = tour.status === 'cancelled' ? 'cancelled' : tour.closed_to_requests ? 'closed' : 'open';
  return (
    <li className="list-none">
      <article className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text">
        <header className="flex flex-wrap items-center gap-2">
          <Badge tone={state === 'open' ? 'brand' : 'neutral'}>{t(`state.${state}`)}</Badge>
          <Badge>{t(`level.${tour.level}`)}</Badge>
          {tour.is_participant && !tour.is_author ? <Badge tone="accent">{t('state.going')}</Badge> : null}
        </header>
        <h3 className="text-base font-semibold">{tour.trail.name ?? t('unknown')}</h3>
        <p className="text-sm">
          <time dateTime={tour.day}>
            {format.dateTime(day, { dateStyle: 'full', timeZone: 'UTC' })}
          </time>
          {' · '}
          {t('spotsLeft', { left: tour.spots_left, total: tour.spots })}
        </p>
        {tour.text ? <p className="line-clamp-3 whitespace-pre-line text-sm">{tour.text}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-muted">
            {t('by', { name: tour.author.display_name || t('unknown') })}
          </p>
          <Button variant="secondary" onClick={() => onOpen(tour.id)}>
            {t('open')}
          </Button>
        </div>
      </article>
    </li>
  );
}

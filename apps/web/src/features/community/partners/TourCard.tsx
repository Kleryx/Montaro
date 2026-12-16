'use client';

import { Badge } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { Tour, TourLevel } from './schemas';
import { Avatar } from '../shared';
import { Button, Icon, type IconName } from '../ui';

export const LEVEL_ICONS: Record<TourLevel, IconName> = {
  easy: 'hill',
  moderate: 'peak',
  demanding: 'mountain',
};
const STATE_ICONS = { open: 'check', closed: 'lock', cancelled: 'close' } as const;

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
          className={`size-2.5 rounded-full border-[1.5px] border-border-strong ${index < taken ? 'bg-border-strong' : ''}`}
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
      <article className="community-card community-card-link community-rise flex flex-col gap-3 p-4 sm:p-5">
        <header className="flex items-start gap-4">
          <time
            dateTime={tour.day}
            className="community-inset flex w-16 shrink-0 flex-col items-center px-2 py-2.5 leading-none"
          >
            <span className="sr-only">
              {format.dateTime(day, { dateStyle: 'full', timeZone: 'UTC' })}
            </span>
            <span aria-hidden="true" className="text-xs font-semibold text-text-muted uppercase">
              {format.dateTime(day, { month: 'short', timeZone: 'UTC' })}
            </span>
            <span aria-hidden="true" className="mt-1 text-2xl font-bold tabular-nums">
              {format.dateTime(day, { day: 'numeric', timeZone: 'UTC' })}
            </span>
            <span aria-hidden="true" className="mt-1 text-xs text-text-muted">
              {format.dateTime(day, { weekday: 'short', timeZone: 'UTC' })}
            </span>
          </time>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h3 className="text-lg leading-snug font-bold break-words">
              {tour.trail.name ?? t('unknown')}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={state === 'open' ? 'accent' : 'neutral'} className="gap-1">
                <Icon name={STATE_ICONS[state]} className="size-3.5" />
                {t(`state.${state}`)}
              </Badge>
              <Badge className="gap-1">
                <Icon name={LEVEL_ICONS[tour.level]} className="size-3.5" />
                {t(`level.${tour.level}`)}
              </Badge>
              {tour.is_participant && !tour.is_author ? (
                <Badge tone="brand" className="gap-1">
                  <Icon name="backpack" className="size-3.5" />
                  {t('state.going')}
                </Badge>
              ) : null}
            </div>
          </div>
        </header>
        {tour.text ? (
          <p className="line-clamp-3 text-sm break-words whitespace-pre-line">{tour.text}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
          <Icon name="people" className="size-[18px] text-text-muted" />
          <SpotDots left={tour.spots_left} total={tour.spots} />
          <span className="font-semibold">
            {t('spotsLeft', { left: tour.spots_left, total: tour.spots })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <p className="flex min-w-0 items-center gap-2 text-sm text-text-muted">
            <Avatar author={tour.author} size={28} />
            <span className="truncate">
              {t('by', { name: tour.author.display_name || t('unknown') })}
            </span>
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpen(tour.id)}
            icon={<Icon name="eye" className="size-4" />}
          >
            {t('open')}
          </Button>
        </div>
      </article>
    </li>
  );
}

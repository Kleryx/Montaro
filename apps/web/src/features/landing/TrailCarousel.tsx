'use client';

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useRef } from 'react';

import type { TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';

import { LandingTrailCard } from './LandingTrailCard';

const ARROW =
  'flex size-11 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

function Arrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  );
}

/**
 * Carousel of the longest trails of the database (#680): real trails from the API, snapped card
 * by card. Mouse and touch scroll it; the previous/next buttons and the left/right arrow keys on
 * the list move one screen; every card is a link, so Tab walks through them too.
 */
export function TrailCarousel({ trails }: { trails: TrailSummary[] }) {
  const t = useTranslations('landing');
  const listRef = useRef<HTMLUListElement>(null);

  const scroll = (direction: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({ left: direction * list.clientWidth * 0.9, behavior: reduce ? 'auto' : 'smooth' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === 'ArrowRight') scroll(1);
    else if (event.key === 'ArrowLeft') scroll(-1);
    else return;
    event.preventDefault();
  };

  return (
    <section
      aria-labelledby="landing-longest-title"
      aria-roledescription="carousel"
      className="flex flex-col gap-5"
    >
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="landing-longest-title" className="text-3xl font-bold tracking-[-0.02em]">
            {t('longest.title')}
          </h2>
          <p className="text-text-muted">{t('longest.lead')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => scroll(-1)} aria-label={t('trails.previous')} aria-controls="landing-longest-list" className={ARROW}>
            <Arrow direction="left" />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={t('trails.next')} aria-controls="landing-longest-list" className={ARROW}>
            <Arrow direction="right" />
          </button>
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- arrow keys scroll the carousel */}
      <ul
        ref={listRef}
        id="landing-longest-list"
        aria-label={t('longest.title')}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:mx-0 md:scroll-px-0 md:gap-6 md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {trails.map((trail) => (
          <LandingTrailCard key={trail.id} trail={trail} />
        ))}
      </ul>
      <div>
        <Link
          href="/explore?sort=length_desc"
          className="inline-flex min-h-11 items-center rounded-full border border-text px-6 font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {t('longest.more')}
        </Link>
      </div>
    </section>
  );
}

'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { type KeyboardEvent, useRef } from 'react';

import type { LandingMember } from './load';

const ARROW =
  'flex size-11 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand mt-press';

function Arrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  );
}

/**
 * New members of the landing page (#1177). Only people who chose to be listed come from the API,
 * and only their display name and joining month are shown: no photo, no email, no activity. The
 * list is scrolled by touch, by the buttons, or by the left and right arrow keys; the buttons are
 * 44 px, and with `prefers-reduced-motion` the scroll is instant. Nothing here traps the focus.
 */
export function MembersCarousel({ members }: { members: LandingMember[] }) {
  const t = useTranslations('landing');
  const format = useFormatter();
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
    <section aria-labelledby="landing-members-title" className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="landing-members-title" className="text-3xl font-bold tracking-[-0.02em]">
            {t('members.title')}
          </h2>
          <p className="text-text-muted">{t('members.lead')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => scroll(-1)} aria-label={t('members.previous')} aria-controls="landing-members-list" className={ARROW}>
            <Arrow direction="left" />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={t('members.next')} aria-controls="landing-members-list" className={ARROW}>
            <Arrow direction="right" />
          </button>
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- arrow keys scroll the carousel */}
      <ul
        ref={listRef}
        id="landing-members-list"
        aria-label={t('members.title')}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:mx-0 md:scroll-px-0 md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {members.map((member, index) => {
          const [year, month] = member.joined_at.split('-').map(Number);
          const joined =
            year && month
              ? format.dateTime(new Date(Date.UTC(year, month - 1, 1)), {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                })
              : null;
          return (
            <li
              key={`${member.name}-${index}`}
              className="mt-lift flex w-[min(60vw,200px)] shrink-0 snap-start flex-col items-center gap-3 rounded-xl border border-border bg-surface p-5 text-center"
            >
              <span
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-surface-muted text-xl font-bold"
              >
                {Array.from(member.name)[0]?.toUpperCase()}
              </span>
              <span className="w-full truncate font-semibold">{member.name}</span>
              {joined ? <span className="text-sm text-text-muted">{t('members.joined', { month: joined })}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

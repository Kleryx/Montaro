'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';

import { fetchTrailPage, trailPageSchema } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api';

import { LandingTrailCard } from './LandingTrailCard';
import type { LandingTrails } from './load';
import { useNearTrails } from './NearTrails';

function Arrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  );
}

/** Cards when the row is loaded in the browser (as many as the server row). */
const ROW_COUNT = 10;
const POPULAR_COUNT = 8;

/**
 * The row asked again from the browser (#1310): the server waits 5 s for the API, which on a
 * sleeping host can take longer to wake up. Popular trails first, else the first trails.
 */
async function loadRow(locale: string, signal: AbortSignal): Promise<LandingTrails> {
  const popular = await apiFetch(`/api/v1/trails/popular?limit=${POPULAR_COUNT}`, {
    schema: trailPageSchema,
    signal,
  }).catch(() => null);
  if (popular && popular.items.length > 0) {
    return { kind: 'ok', trails: popular.items, popular: true };
  }
  const page = await fetchTrailPage(new URLSearchParams({ locale }).toString(), null, signal);
  return { kind: 'ok', trails: page.items.slice(0, ROW_COUNT), popular: false };
}

/** Waits between tries: about a minute in all, the time a sleeping host needs to wake up. */
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 15_000, 25_000];

const ARROW =
  'flex size-11 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface-muted disabled:cursor-default disabled:opacity-40 disabled:hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

/**
 * The trail row under the hero (#660). "Trails to discover" from the server; after the visitor
 * accepts the location (on a click), "Trails near you" with the closest trails. On desktop the
 * arrows next to the title scroll one screen of cards; on phones the row scrolls with the finger.
 */
export function TrailRow({ initial: fromServer }: { initial: LandingTrails }) {
  const t = useTranslations('landing');
  const locale = useLocale();
  // What the server could not load is asked again here, with a few patient retries (#1310).
  const again = useQuery({
    queryKey: ['landing', 'trail-row', locale],
    queryFn: ({ signal }) => loadRow(locale, signal),
    enabled: fromServer.kind === 'unavailable',
    retry: RETRY_DELAYS_MS.length,
    retryDelay: (attempt) => RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? 25_000,
    staleTime: 5 * 60_000,
    // After the last try the error stays, with its button; coming back to the tab does not start
    // another minute of waiting.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const initial: LandingTrails =
    fromServer.kind === 'ok' ? fromServer : (again.data ?? fromServer);
  const retrying = fromServer.kind === 'unavailable' && !again.data && !again.isError;
  const { state } = useNearTrails();
  const listRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const near = state.kind === 'ok' ? state : null;
  const trails = near ? near.trails : initial.kind === 'ok' ? initial.trails : [];
  const popular = !near && initial.kind === 'ok' && initial.popular;
  const title = near ? t('trails.near') : popular ? t('popular.title') : t('trails.title');
  const moreHref = near
    ? `/explore?near=${near.lon},${near.lat}&sort=distance#map=11/${near.lat}/${near.lon}`
    : '/explore';

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    setEdges({
      start: list.scrollLeft <= 1,
      end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTo({ left: 0 });
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      list.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure, trails]);

  const scroll = (direction: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({ left: direction * list.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === 'ArrowRight') scroll(1);
    else if (event.key === 'ArrowLeft') scroll(-1);
    else return;
    event.preventDefault();
  };

  let status: string | null = null;
  if (state.kind === 'locating' || state.kind === 'loading') status = t('trails.nearLoading');
  else if (state.kind === 'denied') status = t('trails.nearDenied');
  else if (state.kind === 'error') status = t('trails.nearError');
  else if (state.kind === 'empty') status = t('trails.nearEmpty');

  return (
    <section aria-labelledby="landing-trails-title" id="landing-trails" className="flex scroll-mt-20 flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="landing-trails-title" className="text-3xl font-bold tracking-[-0.02em]">
            {title}
          </h2>
          {popular ? <p className="text-text-muted">{t('popular.lead')}</p> : null}
        </div>
        {trails.length > 0 ? (
          <div className="hidden gap-2 md:flex">
            <button
              type="button"
              onClick={() => scroll(-1)}
              disabled={edges.start}
              aria-label={t('trails.previous')}
              aria-controls="landing-trail-list"
              className={ARROW}
            >
              <Arrow direction="left" />
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              disabled={edges.end}
              aria-label={t('trails.next')}
              aria-controls="landing-trail-list"
              className={ARROW}
            >
              <Arrow direction="right" />
            </button>
          </div>
        ) : null}
      </div>
      <p role="status" className={status ? 'text-sm text-text-muted' : 'sr-only'}>
        {status}
      </p>
      {trails.length > 0 ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- arrow keys scroll the carousel
        <ul
          ref={listRef}
          id="landing-trail-list"
          aria-label={title}
          tabIndex={0}
          onKeyDown={onKeyDown}
          className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:mx-0 md:scroll-px-0 md:gap-6 md:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {trails.map((trail) => (
            <LandingTrailCard key={trail.id} trail={trail} />
          ))}
        </ul>
      ) : (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-md border border-border p-4 text-text-muted"
        >
          <p>
            {initial.kind === 'ok'
              ? t('trails.empty')
              : retrying
                ? t('trails.retrying')
                : t('trails.unavailable')}
          </p>
          {initial.kind === 'unavailable' && !retrying ? (
            <button
              type="button"
              onClick={() => void again.refetch()}
              className="inline-flex min-h-11 items-center rounded-full border border-text px-5 font-semibold text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {t('trails.retry')}
            </button>
          ) : null}
        </div>
      )}
      <div>
        <Link
          href={moreHref}
          className="inline-flex min-h-11 items-center rounded-full border border-text px-6 font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {popular ? t('popular.more') : t('trails.more')}
        </Link>
      </div>
    </section>
  );
}

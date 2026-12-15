'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { formatDurationRange, formatLength } from '@/features/trail-page/format';
import { Link } from '@/i18n/navigation';

import { searchAscents, searchAscentsKey, type SummitRouteSummary } from './api';
import { useRouteTitle } from './SummitRouteDetails';

/** The list's parameters an ascent can answer; with any other filter on, ascents are not shown. */
const ANSWERS = new Set(['bbox', 'q', 'area_id', 'sort']);

function Row({ route, glass }: { route: SummitRouteSummary; glass: boolean }) {
  const t = useTranslations('summit-routes');
  const format = useFormatter();
  const title = useRouteTitle();
  const facts = [
    formatLength(route.length_m, format.number),
    route.ascent_m === null ? null : `+${format.number(route.ascent_m)} m`,
    route.duration_s === null ? null : formatDurationRange(route.duration_s),
  ].filter(Boolean);
  return (
    <li>
      <Link
        href={`/places/${route.peak_id}?ascent=${route.id}#peak-ascents`}
        className={`mt-ease flex items-center gap-3 rounded-card border p-3 hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${glass ? 'border-white/40 bg-white/60 hover:bg-white/80' : 'border-border bg-surface hover:bg-surface-muted'}`}
      >
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="m3 20 6.5-11 3.5 5.5 2.5-3.5L21 20H3ZM9.5 9V4l3 1.5-3 1.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{title(route)}</span>
          <span className="block text-xs text-text-muted tabular-nums">
            {[...facts, t('composedOf', { count: route.legs.length })].join(' · ')}
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Approved summit ascents above the trails list: in the map's box, for the search or the massif.
 * Nothing shows while loading, on error or when none matches: the trails list stays the main thing.
 */
export function ListAscents({ query, glass = false }: { query: string; glass?: boolean }) {
  const t = useTranslations('summit-routes');
  const params = new URLSearchParams(query);
  const answerable = [...params.keys()].every((key) => ANSWERS.has(key));
  const ascents = useQuery({
    queryKey: searchAscentsKey(query),
    queryFn: ({ signal }) => searchAscents(params, signal),
    enabled: answerable,
  });
  const items = ascents.data?.items ?? [];
  if (!answerable || items.length === 0) return null;
  return (
    <section aria-labelledby="list-ascents" className="flex flex-col gap-2">
      <h2 id="list-ascents" className="text-sm font-semibold">
        {t('list.title', { count: items.length })}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((route) => (
          <Row key={route.id} route={route} glass={glass} />
        ))}
      </ul>
    </section>
  );
}

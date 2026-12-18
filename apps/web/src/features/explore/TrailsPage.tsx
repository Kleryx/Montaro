'use client';

import { SearchIcon } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { CompareBar } from '@/features/trail-compare/CompareBar';
import { useUserLocation } from '@/features/trail-compare/useUserLocation';

import { FiltersPanel, SortSelect } from '../explore-filters/FiltersPanel';
import { applyFilters } from '../explore-filters/filters';
import { useTrailFilters } from '../explore-filters/useTrailFilters';

import { MAX_QUERY, MIN_QUERY } from './api';
import { TrailList } from './TrailList';
import { readTrailsView, type TrailsView, writeTrailsView } from './viewStorage';
import { useTrails } from './useTrails';

/** About one kilometre: the position that goes into the link is rounded, never exact. */
const roundCoord = (value: number) => (Math.round(value * 100) / 100).toString();

/**
 * `/trails` (#1237): every active trail, with the same filters, sort and cards as Explore. All of
 * it lives in the URL (filters, sort, `q`, `near`), so a search can be sent as a link. The list
 * pages through infinite scroll or the "more" button (`TrailList`).
 */
export function TrailsPage() {
  const tp = useTranslations('explore.trailsPage');
  const tf = useTranslations('explore-filters');
  const te = useTranslations('explore');
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const fieldId = useId();
  const { filters, reset, activeCount } = useTrailFilters();
  const trails = useTrails();
  const { state: location, locate } = useUserLocation();

  const q = searchParams.get('q') ?? '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Read after mount so the server and the first client render match.
  const [view, setView] = useState<TrailsView>('list');
  useEffect(() => setView(readTrailsView()), []);
  const chooseView = (next: TrailsView) => {
    setView(next);
    writeTrailsView(next);
  };
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const typed = text.trim();
  const tooShort = typed !== '' && typed.length < MIN_QUERY;

  const go = (next: URLSearchParams) => {
    next.delete('cursor');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tooShort) return;
    const next = new URLSearchParams(searchParams.toString());
    if (typed) next.set('q', typed.slice(0, MAX_QUERY));
    else next.delete('q');
    go(next);
  }

  function clearSearch() {
    setText('');
    document.getElementById(fieldId)?.focus();
    if (!q) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete('q');
    go(next);
  }

  // The position is asked for only after the button; once known it goes into the URL (rounded)
  // and the list is sorted by distance.
  useEffect(() => {
    if (location.kind !== 'ok') return;
    const next = new URLSearchParams(searchParams.toString());
    next.set('near', `${roundCoord(location.point[0])},${roundCoord(location.point[1])}`);
    go(applyFilters(next, { ...filters, sort: 'distance' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it runs once per position found
  }, [location]);

  function stopLocation() {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('near');
    go(applyFilters(next, { ...filters, sort: 'relevance' }));
  }

  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtersOpen]);

  return (
    <div className="mx-auto max-w-page space-y-4 py-2">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold text-balance">{tp('title')}</h1>
        <p className="text-text-muted">{tp('intro')}</p>
      </header>

      <div className="relative flex items-center gap-2">
      <form onSubmit={submit} role="search" className="min-w-0 flex-1">
        <div className="flex items-center gap-2 rounded-full border border-border bg-surface p-1.5 ps-5">
          <label htmlFor={fieldId} className="sr-only">
            {tp('searchLabel')}
          </label>
          <input
            id={fieldId}
            type="search"
            value={text}
            maxLength={MAX_QUERY}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(event) => setText(event.target.value)}
            placeholder={tp('searchPlaceholder')}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {text ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label={tp('clearSearch')}
              title={tp('clearSearch')}
              className="mt-ease flex size-9 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          ) : null}
          <button
            type="submit"
            disabled={tooShort}
            aria-label={tp('searchSubmit')}
            title={tp('searchSubmit')}
            className="mt-ease flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition hover:shadow-card hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <SearchIcon />
          </button>
        </div>
      </form>
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-label={activeCount > 0 ? tp('filtersWithCount', { count: activeCount }) : tp('filters')}
          title={tp('filters')}
          onClick={() => setFiltersOpen((open) => !open)}
          className={`mt-press relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
            activeCount > 0
              ? 'bg-brand text-on-brand hover:brightness-95'
              : 'text-brand hover:bg-surface-muted'
          } ${filtersOpen && activeCount === 0 ? 'bg-surface-muted' : ''}`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="8" cy="17" r="2" />
          </svg>
          {activeCount > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-on-accent ring-2 ring-surface"
            >
              {activeCount}
            </span>
          ) : null}
        </button>
        {activeCount > 0 ? (
          <button
            type="button"
            onClick={reset}
            aria-label={te('empty.reset')}
            title={te('empty.reset')}
            className="mt-press inline-flex size-11 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-brand text-brand hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ) : null}
        {filtersOpen ? (
          <>
            {/* A click outside closes it; on a phone it also dims the page behind. The z-index stays under
                the one of the sub-dropdowns and tooltips (z-50), so they open on top of it. */}
            <div
              aria-hidden="true"
              onClick={() => setFiltersOpen(false)}
              className="fixed inset-0 z-[44] bg-black/40 md:bg-transparent"
            />
            <div
              role="dialog"
              aria-label={tp('filters')}
              className="fixed inset-0 z-[45] flex flex-col overflow-y-auto bg-surface px-4 pt-3 md:absolute md:inset-auto md:top-full md:right-0 md:mt-2 md:max-h-[min(calc(100dvh-10rem),44rem)] md:w-[min(44rem,calc(100vw-3rem))] md:rounded-xl md:border md:border-border md:px-3 md:pt-2 md:shadow-raised"
            >
              <div className="flex items-center justify-between pb-1 md:hidden">
                <h2 className="text-lg font-bold">{tp('filters')}</h2>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  aria-label={tf('close')}
                  className="flex size-11 items-center justify-center rounded-full hover:bg-surface-muted"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
              <FiltersPanel columns={2} onClose={() => setFiltersOpen(false)} />
            </div>
          </>
        ) : null}
        <SortSelect
          bordered
          distance={{
            locate,
            clear: stopLocation,
            locating: location.kind === 'locating',
            locatingLabel: tp('locating'),
          }}
        />
      </div>
      {tooShort ? (
        <p role="status" className="text-sm text-text-muted">
          {tp('searchTooShort', { min: MIN_QUERY })}
        </p>
      ) : null}
      {location.kind === 'denied' ? (
        <p role="alert" className="text-sm text-critical-text">
          {tp('locationDenied')}
        </p>
      ) : null}

      <div role="group" aria-label={tp('view.label')} className="flex items-center gap-1">
        {(['list', 'grid'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={view === option}
            onClick={() => chooseView(option)}
            className={`mt-press min-h-11 rounded-lg border-[1.5px] border-brand px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              view === option ? 'bg-brand text-on-brand' : 'text-brand hover:bg-surface-muted'
            }`}
          >
            {tp(option === 'grid' ? 'view.grid' : 'view.list')}
          </button>
        ))}
      </div>

        <TrailList
          layout={view}
          trails={trails}
          highlightedId={highlightedId}
          onHighlight={setHighlightedId}
          // No details popover on hover here: the card itself already opens the trail (#1318).
          popover={false}
          onReset={() => {
            reset();
            setText('');
          }}
        />
      {/* The same floating "Compare (n)" bar as on Explore and the trail page (#1442). */}
      <CompareBar />
    </div>
  );
}

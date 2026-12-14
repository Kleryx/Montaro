'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { fetchMassifs, fetchTrailPage, type TrailSummary } from '@/features/explore/api';
import { fetchSavedPage, savedListKey } from '@/features/saved-trails/api';
import { MIN_QUERY } from '@/features/search/api';

import { type CompareColumn, columnName } from './columns';
import { SeriesSwatch, seriesAt } from './palette';
import { addRecent, loadRecent } from './recent';
import { MAX_COMPARE } from './selection';
import { TrailPickCard } from './TrailPickCard';

const DEBOUNCE_MS = 250;

type PickProps = {
  chosen: Set<string>;
  full: boolean;
  onPick: (trail: TrailSummary) => void;
};

function Grid({ trails, chosen, full, onPick }: PickProps & { trails: TrailSummary[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {trails.map((trail) => (
        <TrailPickCard
          key={trail.id}
          trail={trail}
          added={chosen.has(trail.slug)}
          disabled={full}
          onPick={onPick}
        />
      ))}
    </ul>
  );
}

/** A page-by-page list of trails: loading, error with retry, empty, and "load more". */
function PagedGrid({
  queryKey,
  fetchPage,
  enabled = true,
  hideWhenEmpty = false,
  ...pick
}: PickProps & {
  queryKey: readonly unknown[];
  fetchPage: (cursor: string | null, signal?: AbortSignal) => Promise<{
    items: TrailSummary[];
    next_cursor: string | null;
  }>;
  enabled?: boolean;
  hideWhenEmpty?: boolean;
}) {
  const t = useTranslations('trail-compare');
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled,
    retry: false,
  });
  if (!enabled) return null;
  if (query.isPending) return <p role="status">{t('pick.loading')}</p>;
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert">{t('pick.error')}</p>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  const trails = query.data.pages.flatMap((page) => page.items);
  if (trails.length === 0) return hideWhenEmpty ? null : <p className="text-text-muted">{t('pick.empty')}</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <Grid trails={trails} {...pick} />
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('pick.loading') : t('pick.more')}
        </Button>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** One mountain group; its trails load only when it is opened. */
function MassifGroup({
  id,
  name,
  count,
  ...pick
}: PickProps & { id: string; name: string; count: number }) {
  const t = useTranslations('trail-compare');
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rounded-md border border-border p-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer font-medium">
        {name} <span className="text-text-muted">({t('pick.trailCount', { count })})</span>
      </summary>
      <div className="pt-3">
        <PagedGrid
          queryKey={['compare-pick', 'massif', id]}
          fetchPage={(cursor, signal) => fetchTrailPage(`area_id=${encodeURIComponent(id)}`, cursor, signal)}
          enabled={open}
          {...pick}
        />
      </div>
    </details>
  );
}

/**
 * Chooses the trails of the comparison: the chosen ones (removable), a search over the names, and
 * a list of trail cards (saved, recent, then by mountain group). One click on a card adds it.
 */
export function CompareSearch({
  columns,
  onAdd,
  onRemove,
}: {
  columns: CompareColumn[];
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
}) {
  const t = useTranslations('trail-compare');
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const [recent, setRecent] = useState<TrailSummary[]>([]);
  useEffect(() => setRecent(loadRecent()), []);

  const full = columns.length >= MAX_COMPARE;
  const chosen = new Set(columns.map((column) => column.slug));
  const searching = debounced.length >= MIN_QUERY;
  const short = text.trim().length > 0 && text.trim().length < MIN_QUERY;

  const onPick = (trail: TrailSummary) => {
    if (chosen.has(trail.slug) || full) return;
    setRecent(addRecent(trail));
    onAdd(trail.slug);
  };
  const pick: PickProps = { chosen, full, onPick };

  const massifs = useQuery({
    queryKey: ['explore-massifs'],
    queryFn: ({ signal }) => fetchMassifs(signal),
    staleTime: 5 * 60_000,
    enabled: !searching,
  });
  // Saved trails need an account; for a visitor (or on an error) the section is simply left out.
  const saved = useInfiniteQuery({
    queryKey: savedListKey,
    queryFn: ({ pageParam, signal }) => fetchSavedPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    retry: false,
    enabled: !searching,
  });
  const savedTrails = saved.data?.pages.flatMap((page) => page.items.map((item) => item.trail)) ?? [];

  return (
    <section aria-labelledby="compare-search-title" className="flex flex-col gap-4">
      <h2 id="compare-search-title" className="text-xl font-semibold">
        {t('search.title')}
      </h2>
      {columns.length > 0 ? (
        <ul aria-label={t('search.chosen')} className="flex flex-wrap gap-2">
          {columns.map((column, index) => (
            <li
              key={column.slug}
              className="flex items-center gap-2 rounded-md border border-border py-1 pl-3 pr-1"
            >
              <SeriesSwatch series={seriesAt(index)} />
              <span className="font-medium">{columnName(column)}</span>
              <Button
                type="button"
                variant="ghost"
                aria-label={t('search.removeAria', { name: columnName(column) })}
                onClick={() => onRemove(column.slug)}
              >
                {t('search.remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? <Callout variant="info">{t('toggle.limit')}</Callout> : null}
      <div className="max-w-xl">
        <Input
          label={t('pick.searchLabel')}
          hint={t('pick.searchHint')}
          type="search"
          value={text}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {short ? <p className="text-text-muted">{t('search.hint')}</p> : null}
      {searching ? (
        <Section title={t('pick.results')}>
          <PagedGrid
            queryKey={['compare-pick', 'search', debounced]}
            fetchPage={(cursor, signal) => fetchTrailPage(`q=${encodeURIComponent(debounced)}`, cursor, signal)}
            {...pick}
          />
        </Section>
      ) : (
        <>
          {savedTrails.length > 0 ? (
            <Section title={t('pick.saved')}>
              <Grid trails={savedTrails} {...pick} />
              {saved.hasNextPage ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="self-start"
                  disabled={saved.isFetchingNextPage}
                  onClick={() => void saved.fetchNextPage()}
                >
                  {t('pick.more')}
                </Button>
              ) : null}
            </Section>
          ) : null}
          {recent.length > 0 ? (
            <Section title={t('pick.recent')}>
              <Grid trails={recent} {...pick} />
            </Section>
          ) : null}
          <Section title={t('pick.groups')}>
            {massifs.isPending ? <p role="status">{t('pick.loading')}</p> : null}
            {massifs.isError ? (
              <div className="flex flex-col items-start gap-2">
                <p role="alert">{t('pick.error')}</p>
                <Button type="button" variant="secondary" onClick={() => void massifs.refetch()}>
                  {t('retry')}
                </Button>
              </div>
            ) : null}
            {massifs.data?.items.length === 0 ? (
              <p className="text-text-muted">{t('pick.empty')}</p>
            ) : null}
            <div className="flex flex-col gap-2">
              {massifs.data?.items.map((massif) => (
                <MassifGroup
                  key={massif.id}
                  id={massif.id}
                  name={massif.name}
                  count={massif.trail_count}
                  {...pick}
                />
              ))}
            </div>
          </Section>
        </>
      )}
    </section>
  );
}

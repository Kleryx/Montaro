'use client';

import { useQueries } from '@tanstack/react-query';
import { Button, Callout } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { fetchTrail, retiredDetailsSchema, trailKey } from '@/features/trail-page/api';
import { fetchProfile, profileKey } from '@/features/trail-profile/api';

import { CompareBars } from './CompareBars';
import { CompareProfiles } from './CompareProfiles';
import { CompareSearch } from './CompareSearch';
import { CompareSummary } from './CompareSummary';
import { CompareTable } from './CompareTable';
import { type CompareColumn, type ColumnState } from './columns';
import { MAX_COMPARE, MIN_COMPARE, setCompare, useCompareSelection } from './selection';
import { useUserLocation } from './useUserLocation';

/** The slugs of `?slugs=a,b,c`, without blanks or repeats. */
export function parseSlugs(value: string | null): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

/** Only an Explore URL (path, query, map hash) of this app is a valid way back; else plain Explore. */
export function exploreHref(value: string | null): string {
  if (!value || !/^\/explore(?:[?#]|$)/.test(value)) return '/explore';
  return value;
}

function stateOf(error: unknown): Exclude<ColumnState, { kind: 'ok' }> {
  if (error instanceof ApiError) {
    if (error.status === 404) return { kind: 'missing' };
    if (error.status === 410) {
      const details = retiredDetailsSchema.safeParse(error.details);
      return { kind: 'retired', name: details.success ? (details.data.name ?? null) : null };
    }
  }
  return { kind: 'error' };
}

/** `/compare?slugs=a,b,c`: the same criteria for up to three trails, side by side. */
export function ComparePage() {
  const t = useTranslations('trail-compare');
  const router = useRouter();
  const { state: location, locate } = useUserLocation();
  const params = useSearchParams();
  const chosen = useCompareSelection();
  // Opened without trails in the address (from the menu): the ones already chosen in this tab.
  const all = params.has('slugs') ? parseSlugs(params.get('slugs')) : chosen;
  const from = params.get('from');
  const back = exploreHref(from);
  const usable = all.slice(0, MAX_COMPARE);
  const ready = usable.length >= MIN_COMPARE;

  const setSlugs = (next: string[]) => {
    // The trail pages and the list show the same choice after a change made here.
    setCompare(next);
    const query = next.map(encodeURIComponent).join(',');
    const keep = from ? `from=${encodeURIComponent(from)}` : '';
    const search = [query ? `slugs=${query}` : '', keep].filter(Boolean).join('&');
    router.replace(search ? `/compare?${search}` : '/compare');
  };

  const trails = useQueries({
    queries: usable.map((slug) => ({
      queryKey: trailKey(slug),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchTrail(slug, signal),
    })),
  });
  const profiles = useQueries({
    queries: usable.map((slug) => ({
      queryKey: profileKey(slug, 'forward'),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchProfile(slug, 'forward', signal),
    })),
  });

  const columns: CompareColumn[] = usable.map((slug, index) => {
    const trailQuery = trails[index];
    const profileQuery = profiles[index];
    let state: ColumnState;
    if (trailQuery?.data) state = { kind: 'ok', trail: trailQuery.data };
    else if (trailQuery?.isError) state = stateOf(trailQuery.error);
    else state = { kind: 'loading' };
    return {
      slug,
      state,
      profile: profileQuery?.data ?? null,
      profileStatus: profileQuery?.isError ? 'error' : profileQuery?.data ? 'ok' : 'loading',
    };
  });
  const failed = trails.some((query) => query.isError && stateOf(query.error).kind === 'error');

  return (
    <div className="mx-auto flex max-w-page-wide flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold md:text-3xl">{t('title')}</h1>
        <p className="text-text-muted">{t('description')}</p>
        <Link href={back} className="inline-flex min-h-11 items-center self-start underline">
          {t('back')}
        </Link>
      </header>
      {all.length > MAX_COMPARE ? (
        <Callout variant="warning">{t('invalid.tooMany')}</Callout>
      ) : null}
      <CompareSearch
        columns={columns}
        onAdd={(slug) => setSlugs([...usable.filter((item) => item !== slug), slug])}
        onRemove={(slug) => setSlugs(usable.filter((item) => item !== slug))}
      />
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert">{t('error')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              for (const query of trails) if (query.isError) void query.refetch();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      ) : null}
      {ready ? (
        <>
          <CompareSummary columns={columns} />
          <section aria-labelledby="compare-table-title" className="flex flex-col gap-3">
            <h2 id="compare-table-title" className="text-xl font-semibold">
              {t('table.title')}
            </h2>
            <div className="flex flex-col items-start gap-2">
              {location.kind === 'ok' ? (
                <p className="text-sm text-text-muted">{t('location.note')}</p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={location.kind === 'locating'}
                  onClick={locate}
                >
                  {location.kind === 'locating' ? t('location.locating') : t('location.ask')}
                </Button>
              )}
              {location.kind === 'denied' ? (
                <p role="alert">{t('location.denied')}</p>
              ) : null}
            </div>
            <CompareTable
              columns={columns}
              userPoint={location.kind === 'ok' ? location.point : null}
            />
          </section>
          <CompareBars columns={columns} />
          <CompareProfiles columns={columns} />
        </>
      ) : (
        <Callout variant="info" title={t('invalid.title')}>
          {t('invalid.message')}
        </Callout>
      )}
    </div>
  );
}

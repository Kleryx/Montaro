'use client';

import { useQueries } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { fetchTrail, retiredDetailsSchema, trailKey } from '@/features/trail-page/api';
import { fetchProfile, profileKey } from '@/features/trail-profile/api';

import { CompareProfiles } from './CompareProfiles';
import { CompareTable } from './CompareTable';
import { type CompareColumn, type ColumnState } from './columns';
import { MAX_COMPARE, MIN_COMPARE } from './selection';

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

/** `/compare?slugs=a,b,c`: the same criteria for two or three trails, side by side. */
export function ComparePage() {
  const t = useTranslations('trail-compare');
  const slugs = parseSlugs(useSearchParams().get('slugs'));
  const valid = slugs.length >= MIN_COMPARE && slugs.length <= MAX_COMPARE;
  const usable = valid ? slugs : [];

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

  if (!valid) {
    return (
      <section className="mx-auto flex max-w-3xl flex-col items-start gap-3 p-4">
        <h1 className="text-2xl font-bold">{t('invalid.title')}</h1>
        <p role="alert">{t('invalid.message')}</p>
        <Link href="/" className="inline-flex min-h-11 items-center underline">
          {t('back')}
        </Link>
      </section>
    );
  }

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
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold md:text-3xl">{t('title')}</h1>
        <p className="text-text-muted">{t('description')}</p>
        <Link href="/" className="inline-flex min-h-11 items-center self-start underline">
          {t('back')}
        </Link>
      </header>
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert">{t('error')}</p>
          <button
            type="button"
            onClick={() => {
              for (const query of trails) if (query.isError) void query.refetch();
            }}
            className="min-h-11 min-w-11 rounded-md border border-border px-4 font-medium"
          >
            {t('retry')}
          </button>
        </div>
      ) : null}
      <CompareTable columns={columns} />
      <CompareProfiles columns={columns} />
    </div>
  );
}

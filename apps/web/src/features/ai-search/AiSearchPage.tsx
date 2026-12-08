'use client';

import { useMutation } from '@tanstack/react-query';
import { Button, Callout } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { AiResults } from './AiResults';
import { type AiFilters, type AiSearchResponse, fetchAiSearch, MAX_QUERY, MIN_QUERY } from './api';
import { FilterChips } from './FilterChips';
import { filtersToQuery } from './filters';

const EXAMPLES = ['one', 'two', 'three'] as const;

interface Answer {
  searchId: number;
  response: AiSearchResponse;
}

/** `/search/ai`: describe the hike in words; the AI answers with filters, the trails come from Montaro. */
export function AiSearchPage() {
  const t = useTranslations('ai-search');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const router = useRouter();
  const fieldId = useId();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [filters, setFilters] = useState<AiFilters>({});
  const [searchCount, setSearchCount] = useState(0);

  const search = useMutation({
    mutationFn: (query: string) => fetchAiSearch(query, locale),
    onSuccess: (response) => {
      const searchId = searchCount + 1;
      setSearchCount(searchId);
      setAnswer({ searchId, response });
      setFilters(response.filters);
    },
    onError: (error, query) => {
      // Without a provider the regular search takes over, with a note on the next page.
      if (error instanceof ApiError && error.code === 'provider_not_configured') {
        router.push(`/search?q=${encodeURIComponent(query)}&notice=ai-unavailable`);
      }
    },
  });

  const query = text.trim().replace(/\s+/g, ' ');
  const tooShort = query.length < MIN_QUERY;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tooShort || search.isPending) return;
    search.mutate(query);
  }

  function errorMessage(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.code === 'query_too_short') return t('errors.tooShort', { min: MIN_QUERY });
      if (error.code === 'query_too_long') return t('errors.tooLong', { max: MAX_QUERY });
      if (error.code === 'rate_limited' || error.status === 429) return t('errors.rateLimited');
      if (error.code === 'provider_unavailable' || error.status === 502) {
        return t('errors.unavailable');
      }
      if (error.code === 'network_error') return t('errors.network');
    }
    return t('errors.generic');
  }

  const showError =
    search.isError &&
    !(search.error instanceof ApiError && search.error.code === 'provider_not_configured');

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-text-muted">{t('disclaimer')}</p>

      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId} className="font-medium">
            {t('label')}
          </label>
          <textarea
            id={fieldId}
            value={text}
            maxLength={MAX_QUERY}
            rows={3}
            aria-describedby={`${fieldId}-hint`}
            onChange={(event) => setText(event.target.value)}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text"
          />
          <p id={`${fieldId}-hint`} className="text-sm text-text-muted">
            {t('hint', { min: MIN_QUERY, max: MAX_QUERY })}
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium">{t('examplesTitle')}</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {EXAMPLES.map((key) => (
              <li key={key}>
                <Button
                  variant="secondary"
                  className="h-auto py-2 text-left"
                  onClick={() => setText(t(`examples.${key}`))}
                >
                  {t(`examples.${key}`)}
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <Button type="submit" disabled={tooShort || search.isPending}>
          {search.isPending ? t('searching') : t('submit')}
        </Button>
      </form>

      {showError ? (
        <div className="space-y-3">
          <Callout variant="critical" title={errorMessage(search.error)} />
          <p>
            <Link
              href={`/search?q=${encodeURIComponent(query)}`}
              className="inline-flex min-h-11 items-center underline"
            >
              {t('fallbackLink')}
            </Link>
          </p>
        </div>
      ) : null}

      {answer ? (
        <section aria-labelledby={`${fieldId}-understood`} className="space-y-4">
          <h2 id={`${fieldId}-understood`} className="text-lg font-semibold">
            {t('understoodTitle')}
          </h2>
          <FilterChips filters={filters} onChange={setFilters} />
          {answer.response.unsupported.length > 0 ? (
            <p>{t('unsupported', { items: answer.response.unsupported.join(', ') })}</p>
          ) : null}
          <AiResults
            key={answer.searchId}
            query={filtersToQuery(filters)}
            initial={{
              query: filtersToQuery(answer.response.filters),
              items: answer.response.results.items,
              nextCursor: answer.response.results.next_cursor,
              searchId: answer.searchId,
            }}
          />
        </section>
      ) : null}
    </main>
  );
}

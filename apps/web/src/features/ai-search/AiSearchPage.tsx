'use client';

import { useMutation } from '@tanstack/react-query';
import { Button, Callout, Field } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import './ai-search.css';
import { AiResults } from './AiResults';
import { AiGuardNotes, AiLimitMessage, isCaptchaError, isLimitError, useAiGuard } from './AiGuard';
import { type AiFilters, type AiSearchResponse, fetchAiSearch, MAX_QUERY, MIN_QUERY } from './api';
import { TrailCard } from '../explore/TrailCard';
import { FilterChips } from './FilterChips';
import { filtersToQuery } from './filters';

const EXAMPLES = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
] as const;

interface Answer {
  searchId: number;
  response: AiSearchResponse;
}

/** `/search/ai`: describe the hike in words; the AI answers with filters, the trails come from Montaro. */
export function AiSearchPage() {
  const t = useTranslations('ai-search');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const fieldId = useId();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [filters, setFilters] = useState<AiFilters>({});
  const [searchCount, setSearchCount] = useState(0);
  const guard = useAiGuard();

  const search = useMutation({
    mutationFn: (query: string) => fetchAiSearch(query, locale, guard.token),
    onSettled: () => guard.afterSearch(),
    onSuccess: (response) => {
      const searchId = searchCount + 1;
      setSearchCount(searchId);
      setAnswer({ searchId, response });
      setFilters(response.filters);
    },
  });

  const query = text.trim().replace(/\s+/g, ' ');
  const tooShort = query.length < MIN_QUERY;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tooShort || search.isPending || guard.limitReached || guard.waitingForCheck) return;
    search.mutate(query);
  }

  function errorMessage(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.code === 'provider_not_configured') return t('errors.notConfigured');
      if (error.code === 'query_too_short') return t('errors.tooShort', { min: MIN_QUERY });
      if (error.code === 'query_too_long') return t('errors.tooLong', { max: MAX_QUERY });
      if (error.code === 'captcha_failed') return t('errors.captcha');
      if (error.code === 'rate_limited' || error.status === 429) return t('errors.rateLimited');
      if (error.code === 'provider_unavailable' || error.status === 502) {
        return t('errors.unavailable');
      }
      if (error.code === 'network_error') return t('errors.network');
    }
    return t('errors.generic');
  }

  const notConfigured =
    search.error instanceof ApiError && search.error.code === 'provider_not_configured';

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{t('title')}</h1>
        <p className="text-text-muted">{t('disclaimer')}</p>
      </header>

      <form onSubmit={submit} className="space-y-4">
        <div className="mt-ai-field" data-thinking={search.isPending ? 'true' : 'false'}>
          <Field id={fieldId} label={t('label')} hint={t('hint', { min: MIN_QUERY, max: MAX_QUERY })}>
            <textarea
              id={fieldId}
              value={text}
              maxLength={MAX_QUERY}
              rows={4}
              aria-describedby={`${fieldId}-hint`}
              onChange={(event) => setText(event.target.value)}
              className="min-h-24 rounded-lg border border-border-strong bg-surface px-4 py-3 text-lg text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('examplesTitle')}</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {EXAMPLES.map((key) => (
              <li key={key}>
                <Button
                  variant="secondary"
                  className="h-auto min-h-11 py-2 text-left"
                  onClick={() => setText(t(`examples.${key}`))}
                >
                  {t(`examples.${key}`)}
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="submit"
            size="lg"
            disabled={tooShort || search.isPending || guard.limitReached || guard.waitingForCheck}
          >
            {search.isPending ? t('searching') : t('submit')}
          </Button>
          {search.isPending ? (
            <span role="status" className="flex items-center gap-2 text-text-muted">
              <span aria-hidden="true" className="flex items-center gap-1">
                <span className="mt-ai-dot" />
                <span className="mt-ai-dot" />
                <span className="mt-ai-dot" />
              </span>
              {t('thinking')}
            </span>
          ) : null}
        </div>
      </form>

      <AiGuardNotes
        guard={guard}
        quota={answer?.response.quota}
        className="space-y-1 text-text-muted"
      />

      {guard.limitReached || isLimitError(search.error) ? (
        <Callout variant="info" title={t('limit.title')}>
          <AiLimitMessage data={guard.data} />
        </Callout>
      ) : null}

      {search.isError && !isLimitError(search.error) ? (
        <div className="space-y-3">
          <Callout
            variant={notConfigured || isCaptchaError(search.error) ? 'info' : 'critical'}
            title={errorMessage(search.error)}
          />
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

      {answer?.response.fallback ? (
        <section aria-labelledby={`${fieldId}-fallback`} className="space-y-4">
          <Callout
            variant="info"
            title={
              answer.response.fallback === 'budget_exhausted'
                ? t('fallbackBudget')
                : t('fallbackNotice')
            }
          />
          <h2 id={`${fieldId}-fallback`} className="text-lg font-semibold">
            {t('results.title')}
          </h2>
          {answer.response.results.items.length === 0 ? (
            <p>{t('results.empty')}</p>
          ) : (
            <ul aria-label={t('results.list')} className="m-0 flex list-none flex-col gap-2 p-0">
              {answer.response.results.items.map((trail) => (
                <TrailCard key={trail.id} trail={trail} />
              ))}
            </ul>
          )}
          <p>
            <Link
              href={`/search?q=${encodeURIComponent(query)}`}
              className="inline-flex min-h-11 items-center underline"
            >
              {t('fallbackLink')}
            </Link>
          </p>
        </section>
      ) : null}

      {answer && !answer.response.fallback ? (
        <section aria-labelledby={`${fieldId}-understood`} className="mt-ai-answer space-y-4">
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

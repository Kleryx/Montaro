'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Callout } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import '../search/search.css';
import './ai-search.css';
import { AiGuardNotes, AiLimitMessage, isCaptchaError, isLimitError, useAiGuard, useAiQuota } from './AiGuard';
import { AiResults } from './AiResults';
import { AiSteps, applyStep } from './AiSteps';
import { AiTrailList } from './AiTrailCard';
import { type AiFilters, type AiSearchResponse, type AiStepEvent, MAX_QUERY, MIN_QUERY, streamAiSearch } from './api';
import { FilterChips } from './FilterChips';
import { filtersToQuery } from './filters';

/** A search to run: `force` skips the answer kept for the same question in this visit. */
export interface AiRequest {
  n: number;
  q: string;
  force: boolean;
}

interface Answer {
  searchId: number;
  response: AiSearchResponse;
}

const answerKey = (locale: string, q: string) => ['ai-search', 'answer', locale, q] as const;

/**
 * The AI half of the search page: asks `POST /api/v1/ai-search/stream`, shows the steps the API
 * reports while it works, then what was understood, what could not be filtered and the trails.
 * The quota, the bot check and the limits are those of the AI search; nothing here decides them.
 */
export function AiSearchPanel({ request }: { request: AiRequest | null }) {
  const t = useTranslations('ai-search');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const id = useId();
  const queryClient = useQueryClient();
  const guard = useAiGuard();
  const quotaState = useAiQuota();

  const [steps, setSteps] = useState<AiStepEvent[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [filters, setFilters] = useState<AiFilters>({});
  const [lastQuery, setLastQuery] = useState('');
  const searches = useRef(0);
  const handled = useRef(0);
  // Only the newest run may write its result (an older one that finishes late is ignored).
  const current = useRef(0);

  const show = (response: AiSearchResponse) => {
    searches.current += 1;
    setAnswer({ searchId: searches.current, response });
    setFilters(response.filters);
  };

  async function run(q: string) {
    const token = ++current.current;
    setPending(true);
    setError(null);
    setAnswer(null);
    setSteps([]);
    setLastQuery(q);
    try {
      const response = await streamAiSearch(q, locale, {
        turnstileToken: guard.token,
        onStep: (event) => {
          if (current.current === token) setSteps((list) => applyStep(list, event));
        },
      });
      if (current.current !== token) return;
      queryClient.setQueryData(answerKey(locale, q), response);
      show(response);
    } catch (caught) {
      if (current.current === token) setError(caught);
    } finally {
      if (current.current === token) setPending(false);
      guard.afterSearch();
    }
  }

  // Starts the requested search once the quota is known and the bot check (if any) has a token.
  useEffect(() => {
    if (!request || handled.current === request.n) return;
    if (quotaState.isPending || guard.waitingForCheck) return;
    handled.current = request.n;
    setLastQuery(request.q);
    if (guard.limitReached) return;
    const kept = request.force
      ? undefined
      : queryClient.getQueryData<AiSearchResponse>(answerKey(locale, request.q));
    if (kept) {
      setError(null);
      setSteps([]);
      show(kept);
      return;
    }
    void run(request.q);
    // `run` and `show` only read refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, quotaState.isPending, guard.waitingForCheck, guard.limitReached]);

  function messageFor(code: string | undefined, status: number | undefined, fallback: string) {
    if (code === 'provider_not_configured') return t('errors.notConfigured');
    if (code === 'query_too_short') return t('errors.tooShort', { min: MIN_QUERY });
    if (code === 'query_too_long') return t('errors.tooLong', { max: MAX_QUERY });
    if (code === 'captcha_failed') return t('errors.captcha');
    if (code === 'rate_limited' || status === 429) return t('errors.rateLimited');
    if (code === 'provider_unavailable' || status === 502) return t('errors.unavailable');
    if (code === 'network_error') return t('errors.network');
    return fallback;
  }
  const errorMessage = (caught: unknown) =>
    caught instanceof ApiError
      ? messageFor(caught.code, caught.status, t('errors.generic'))
      : t('errors.generic');

  const notConfigured = error instanceof ApiError && error.code === 'provider_not_configured';
  const showLimit = guard.limitReached || isLimitError(error);
  const searchHref = `/search?q=${encodeURIComponent(lastQuery || request?.q || '')}`;
  const response = answer?.response;

  return (
    <div className="space-y-5">
      <AiGuardNotes guard={guard} quota={response?.quota} className="space-y-1 text-text-muted" />

      {showLimit ? (
        <Callout variant="info" title={t('limit.title')}>
          <AiLimitMessage data={guard.data} />
        </Callout>
      ) : null}

      <AiSteps
        steps={steps}
        working={pending}
        errorText={(step) => messageFor(step.code, undefined, step.message ?? t('errors.generic'))}
        sortLabel={(sort) => t(`values.sort.${sort}` as 'values.sort.relevance')}
      />

      {error && !isLimitError(error) ? (
        <div className="space-y-3" role="alert">
          <Callout
            variant={notConfigured || isCaptchaError(error) ? 'info' : 'critical'}
            title={errorMessage(error)}
          />
          <p>
            <Link href={searchHref} className="inline-flex min-h-11 items-center underline">
              {t('fallbackLink')}
            </Link>
          </p>
        </div>
      ) : null}

      {response?.fallback ? (
        <section aria-labelledby={`${id}-fallback`} className="space-y-4">
          <Callout
            variant="info"
            title={response.fallback === 'budget_exhausted' ? t('fallbackBudget') : t('fallbackNotice')}
          />
          <h2 id={`${id}-fallback`} className="text-lg font-semibold">
            {t('results.title')}
          </h2>
          {response.results.items.length === 0 ? (
            <p>{t('results.empty')}</p>
          ) : (
            <AiTrailList items={response.results.items} />
          )}
          <p>
            <Link href={searchHref} className="inline-flex min-h-11 items-center underline">
              {t('fallbackLink')}
            </Link>
          </p>
        </section>
      ) : null}

      {answer && response && !response.fallback ? (
        <section aria-labelledby={`${id}-understood`} className="mt-ai-answer space-y-4">
          <h2 id={`${id}-understood`} className="text-lg font-semibold">
            {t('understoodTitle')}
          </h2>
          <FilterChips filters={filters} onChange={setFilters} />
          {response.unsupported.length > 0 ? (
            <div className="mt-ai-glass space-y-1 rounded-xl p-3">
              <h3 className="text-sm font-semibold">{t('unsupportedTitle')}</h3>
              <ul className="m-0 list-disc ps-5 text-text-muted">
                {response.unsupported.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="text-xs text-text-muted">{t('unsupportedNote')}</p>
            </div>
          ) : null}
          <AiResults
            key={answer.searchId}
            query={filtersToQuery(filters)}
            initial={{
              query: filtersToQuery(response.filters),
              items: response.results.items,
              nextCursor: response.results.next_cursor,
              searchId: answer.searchId,
            }}
          />
        </section>
      ) : null}
    </div>
  );
}

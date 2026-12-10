'use client';

import { useMutation } from '@tanstack/react-query';
import { Button, Callout, Field } from '@montaro/ui';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import './ai-search.css';
import { AiResults } from './AiResults';
import { AiGuardNotes, AiLimitMessage, isCaptchaError, isLimitError, useAiGuard } from './AiGuard';
import { type AiFilters, type AiSearchResponse, fetchAiSearch, MAX_QUERY, MIN_QUERY } from './api';
import { blurOf, HERO } from '../landing/photos';
import { AiTrailList } from './AiTrailCard';
import { FilterChips } from './FilterChips';
import { filtersToQuery } from './filters';

// A few examples are enough; they are only questions to fill the field, not claims about trails.
const EXAMPLES = ['one', 'two', 'three', 'five', 'eight'] as const;

/** A small sparkle that marks the page as AI search; decorative. */
function SparkleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      className="mt-ai-sparkle"
    >
      <path d="M12 2l1.9 5.6a3 3 0 0 0 1.9 1.9L21.4 11.4a.7.7 0 0 1 0 1.3l-5.6 1.9a3 3 0 0 0-1.9 1.9L12 22a.7.7 0 0 1-1.3 0l-1.9-5.5a3 3 0 0 0-1.9-1.9L1.4 12.7a.7.7 0 0 1 0-1.3l5.6-1.9a3 3 0 0 0 1.9-1.9L10.7 2a.7.7 0 0 1 1.3 0z" />
    </svg>
  );
}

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

  const showLimit = guard.limitReached || isLimitError(search.error);

  return (
    <main className="pb-10">
      <section className="mt-ai-hero relative isolate overflow-hidden">
        <Image
          src={HERO.src}
          alt={t('hero.alt')}
          fill
          priority
          sizes="100vw"
          placeholder="blur"
          blurDataURL={blurOf(HERO.color)}
          className="-z-20 object-cover"
        />
        <div aria-hidden="true" className="mt-ai-scrim absolute inset-0 -z-10" />
        <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pt-12 pb-8 sm:pt-20 sm:pb-12">
          <header className="space-y-3 text-white">
            <p className="mt-ai-badge inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium">
              <SparkleIcon size={16} />
              {t('badge')}
            </p>
            <h1 className="text-3xl font-semibold text-balance sm:text-4xl">{t('title')}</h1>
            <p className="max-w-prose text-white/90">{t('disclaimer')}</p>
          </header>

          <div className="mt-ai-glass space-y-4 rounded-2xl p-4 sm:p-5">
            <form onSubmit={submit} className="space-y-4">
              <div className="mt-ai-field" data-thinking={search.isPending ? 'true' : 'false'}>
                <Field
                  id={fieldId}
                  label={t('label')}
                  hint={t('hint', { min: MIN_QUERY, max: MAX_QUERY })}
                >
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
                        className="h-auto min-h-11 rounded-full py-2 text-left"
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
                  disabled={
                    tooShort || search.isPending || guard.limitReached || guard.waitingForCheck
                  }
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

            {showLimit ? (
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
          </div>
        </div>
        <p className="absolute right-2 bottom-1 text-[11px] leading-tight text-white/80">
          <a
            href={HERO.page}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-6 items-center underline"
          >
            {t('hero.credit', { author: HERO.author, license: HERO.license })}
          </a>
        </p>
      </section>

      <div className="mx-auto max-w-5xl space-y-5 px-4 pt-6">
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
            <AiTrailList items={answer.response.results.items} />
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
      </div>
    </main>
  );
}

'use client';

import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { fetchAiSearch, MAX_QUERY, MIN_QUERY } from '@/features/ai-search/api';
import {
  AiGuardNotes,
  AiLimitMessage,
  isCaptchaError,
  isLimitError,
  useAiGuard,
} from '@/features/ai-search/AiGuard';
import { filtersToQuery } from '@/features/ai-search/filters';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

const SHOWN = 5;
const EXAMPLES = ['0', '1', '2', '3', '4'] as const;
const ROTATE_MS = 3500;

/**
 * The search of the landing page (#685): the visitor describes the hike and the AI search (#98)
 * turns it into filters; the trails come from Montaro. Without a configured provider
 * (`provider_not_configured`) the regular search takes over with a note, never made-up AI results.
 */
export function LandingSearch() {
  const t = useTranslations('landing.search');
  const tAi = useTranslations('ai-search');
  const guard = useAiGuard();
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState('');
  const [calm, setCalm] = useState(true);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // The examples move only with motion allowed (`prefers-reduced-motion` keeps the first one),
  // and keep going on click, until the visitor types.
  useEffect(() => {
    setCalm(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  const moving = !calm && text === '';
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % EXAMPLES.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [moving]);

  const query = text.trim().replace(/\s+/g, ' ');
  const tooShort = query.length < MIN_QUERY;

  const search = useMutation({
    mutationFn: (value: string) => fetchAiSearch(value, locale, guard.token),
    onSettled: () => guard.afterSearch(),
    onError: (error, value) => {
      if (error instanceof ApiError && error.code === 'provider_not_configured') {
        router.push(`/search?q=${encodeURIComponent(value)}&notice=ai-unavailable`);
      }
    },
  });

  const error = search.error;
  const redirecting = error instanceof ApiError && error.code === 'provider_not_configured';
  const limited = guard.limitReached || isLimitError(error);
  const blocked = limited || guard.waitingForCheck;
  const message = (() => {
    if (!(error instanceof ApiError)) return t('errors.generic');
    if (isCaptchaError(error)) return tAi('errors.captcha');
    if (error.code === 'rate_limited' || error.status === 429) return t('errors.rateLimited');
    if (error.code === 'provider_unavailable' || error.status === 502) return t('errors.unavailable');
    if (error.code === 'network_error') return t('errors.network');
    return t('errors.generic');
  })();

  const items = search.data?.results.items.slice(0, SHOWN) ?? [];
  const all = search.data ? filtersToQuery(search.data.filters) : '';

  return (
    <div className="relative w-full text-left">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (!tooShort && !search.isPending && !blocked) search.mutate(query);
        }}
        className="relative"
      >
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('label')}
        </label>
        <input
          id={`${id}-q`}
          type="search"
          value={text}
          maxLength={MAX_QUERY}
          autoComplete="off"
          placeholder={t('placeholder')}
          ref={inputRef}
          onChange={(event) => setText(event.target.value)}
          className={`h-14 w-full rounded-full border border-white/35 bg-white/20 pr-14 pl-16 text-base text-white shadow-[0_8px_32px_rgba(0,0,0,0.25)] backdrop-blur-md transition-colors outline-none focus:border-white/80 focus:bg-white/30 motion-reduce:transition-none md:h-16 md:pr-16 md:pl-[4.5rem] md:text-lg [&::-webkit-search-cancel-button]:appearance-none ${
            moving ? 'placeholder:text-transparent' : 'placeholder:text-white/90'
          }`}
        />
        {moving ? (
          <span
            key={index}
            aria-hidden="true"
            className="mt-example pointer-events-none absolute top-0 right-14 left-16 flex h-14 items-center truncate text-base text-white/90 md:right-16 md:left-[4.5rem] md:h-16 md:text-lg"
          >
            {t(`examples.${EXAMPLES[index]}`)}
          </span>
        ) : null}
        {text !== '' ? (
          <button
            type="button"
            aria-label={t('clear')}
            onClick={() => {
              setText('');
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-4 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white md:right-5"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        ) : null}
        {/* The white circle on the left is the search button: Enter submits too. */}
        <button
          type="submit"
          aria-label={search.isPending ? t('searching') : t('submit')}
          aria-busy={search.isPending}
          disabled={search.isPending || blocked}
          onClick={(event) => {
            if (tooShort) {
              event.preventDefault();
              inputRef.current?.focus();
            }
          }}
          className="mt-press mt-ai absolute top-1.5 left-1.5 flex size-11 items-center justify-center rounded-full bg-white text-[#161F13] shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70 md:top-2 md:left-2 md:size-12"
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
            className={search.isPending ? 'animate-pulse' : undefined}
          >
            {/* AI sparkles: the search understands a description in plain words. */}
            <path className="mt-ai-star" d="M10 3.5 11.6 8a2 2 0 0 0 1.3 1.3L17.5 11l-4.6 1.6a2 2 0 0 0-1.3 1.3L10 18.5l-1.6-4.6a2 2 0 0 0-1.3-1.3L2.5 11l4.6-1.6A2 2 0 0 0 8.4 8z" fill="currentColor" />
            <path className="mt-ai-spark mt-ai-spark-a" d="M18.5 2.5v4M16.5 4.5h4" />
            <path className="mt-ai-spark mt-ai-spark-b" d="M19 16v3M17.5 17.5h3" />
          </svg>
        </button>
      </form>
      <p className="mt-3 text-center text-sm font-medium text-balance text-white/95 [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">
        {t('agent')}
      </p>
      <AiGuardNotes
        guard={guard}
        quota={search.data?.quota}
        className="mt-1 space-y-1 text-center text-white/95 [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]"
      />
      <p role="status" aria-live="polite" className="sr-only">
        {search.isPending ? t('searching') : search.isSuccess ? t('count', { count: items.length }) : ''}
      </p>

      {limited ? (
        <div role="alert" className="mt-3 rounded-xl bg-white p-4 text-[#161F13] shadow-lg">
          <p className="font-semibold">{tAi('limit.title')}</p>
          <AiLimitMessage data={guard.data} linkClassName="font-semibold underline" />
          <Link
            href={`/search?q=${encodeURIComponent(query)}`}
            className="mt-1 inline-flex min-h-11 items-center underline"
          >
            {t('fallbackLink')}
          </Link>
        </div>
      ) : null}
      {search.isError && !redirecting && !isLimitError(error) ? (
        <div role="alert" className="mt-3 rounded-xl bg-white p-4 text-[#161F13] shadow-lg">
          <p>{message}</p>
          <Link
            href={`/search?q=${encodeURIComponent(query)}`}
            className="mt-1 inline-flex min-h-11 items-center underline"
          >
            {t('fallbackLink')}
          </Link>
        </div>
      ) : null}
      {redirecting ? (
        <p role="status" className="mt-3 text-center text-sm text-white">
          {t('unavailable')}
        </p>
      ) : null}

      {search.isSuccess ? (
        <section aria-label={t('results')} className="mt-3 rounded-xl bg-white p-4 text-[#161F13] shadow-lg">
          {search.data.fallback ? (
            <p className="mb-2 font-medium">
              {search.data.fallback === 'budget_exhausted'
                ? tAi('fallbackBudget')
                : tAi('fallbackNotice')}
            </p>
          ) : null}
          {items.length === 0 ? (
            <p>{t('empty')}</p>
          ) : (
            <>
              <ul className="m-0 flex list-none flex-col p-0">
                {items.map((trail) => (
                  <li key={trail.id}>
                    <Link
                      href={`/trails/${encodeURIComponent(trail.slug)}`}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-1 hover:bg-[#EEF2EF] focus-visible:outline-2 focus-visible:outline-[#1E5BB8]"
                    >
                      <span className="font-medium">{trail.name.trim() || t('untitled')}</span>
                      <span className="text-sm text-[#535B52]">
                        {trail.length_m === null
                          ? t('unknown')
                          : `${(trail.length_m / 1000).toFixed(1)} km`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={
                  search.data.fallback
                    ? `/search?q=${encodeURIComponent(query)}`
                    : all
                      ? `/explore?${all}`
                      : '/explore'
                }
                className="mt-2 inline-flex min-h-11 items-center font-semibold underline"
              >
                {t('seeAll')}
              </Link>
            </>
          )}
          <p className="mt-2 text-xs text-[#535B52]">{t('disclaimer')}</p>
        </section>
      ) : null}
    </div>
  );
}

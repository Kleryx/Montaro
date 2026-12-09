'use client';

import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { fetchAiSearch, MAX_QUERY, MIN_QUERY } from '@/features/ai-search/api';
import { filtersToQuery } from '@/features/ai-search/filters';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

const SHOWN = 5;
const EXAMPLES = ['0', '1', '2', '3'] as const;
const ROTATE_MS = 3500;

/**
 * The search of the landing page (#685): the visitor describes the hike and the AI search (#98)
 * turns it into filters; the trails come from Montaro. Without a configured provider
 * (`provider_not_configured`) the regular search takes over with a note, never made-up AI results.
 */
export function LandingSearch() {
  const t = useTranslations('landing.search');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [calm, setCalm] = useState(true);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // The examples move only with motion allowed (`prefers-reduced-motion` keeps the first one),
  // and stop while the field has focus or text.
  useEffect(() => {
    setCalm(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  const moving = !calm && !focused && text === '';
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % EXAMPLES.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [moving]);

  const query = text.trim().replace(/\s+/g, ' ');
  const tooShort = query.length < MIN_QUERY;

  const search = useMutation({
    mutationFn: (value: string) => fetchAiSearch(value, locale),
    onError: (error, value) => {
      if (error instanceof ApiError && error.code === 'provider_not_configured') {
        router.push(`/search?q=${encodeURIComponent(value)}&notice=ai-unavailable`);
      }
    },
  });

  const error = search.error;
  const redirecting = error instanceof ApiError && error.code === 'provider_not_configured';
  const message = (() => {
    if (!(error instanceof ApiError)) return t('errors.generic');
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
          if (!tooShort && !search.isPending) search.mutate(query);
        }}
        className="relative"
      >
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('label')}
        </label>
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
          className="pointer-events-none absolute top-[17px] left-5 text-[#17251E]"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          id={`${id}-q`}
          type="search"
          value={text}
          maxLength={MAX_QUERY}
          autoComplete="off"
          placeholder={t('placeholder')}
          ref={inputRef}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={`h-14 w-full rounded-full border-0 bg-white pr-28 pl-13 text-base text-[#17251E] shadow-[0_6px_24px_rgba(10,18,14,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:text-lg ${
            moving ? 'placeholder:text-transparent' : 'placeholder:text-[#5B6B62]'
          }`}
        />
        {moving ? (
          <span
            key={index}
            aria-hidden="true"
            className="mt-example pointer-events-none absolute top-0 right-28 left-13 flex h-14 items-center truncate text-base text-[#5B6B62] md:text-lg"
          >
            {t(`examples.${EXAMPLES[index]}`)}
          </span>
        ) : null}
        <button
          type="submit"
          disabled={tooShort || search.isPending}
          className="mt-press absolute top-2 right-2 h-10 rounded-full bg-[#17251E] px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
        >
          {search.isPending ? t('searching') : t('submit')}
        </button>
      </form>
      <p className="mt-2 text-center text-sm text-white/85">{t('hint')}</p>
      <ul aria-label={t('examplesLabel')} className="m-0 mt-2 flex list-none flex-wrap justify-center gap-2 p-0">
        {EXAMPLES.map((key) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => {
                setText(t(`examples.${key}`));
                inputRef.current?.focus();
              }}
              className="mt-press min-h-11 rounded-full border border-white/50 bg-white/15 px-4 text-sm text-white hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t(`examples.${key}`)}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="sr-only">
        {search.isPending ? t('searching') : search.isSuccess ? t('count', { count: items.length }) : ''}
      </p>

      {search.isError && !redirecting ? (
        <div role="alert" className="mt-3 rounded-xl bg-white p-4 text-[#17251E] shadow-lg">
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
        <section aria-label={t('results')} className="mt-3 rounded-xl bg-white p-4 text-[#17251E] shadow-lg">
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
                      <span className="text-sm text-[#5B6B62]">
                        {trail.length_m === null
                          ? t('unknown')
                          : `${(trail.length_m / 1000).toFixed(1)} km`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={all ? `/explore?${all}` : '/explore'}
                className="mt-2 inline-flex min-h-11 items-center font-semibold underline"
              >
                {t('seeAll')}
              </Link>
            </>
          )}
          <p className="mt-2 text-xs text-[#5B6B62]">{t('disclaimer')}</p>
        </section>
      ) : null}
    </div>
  );
}

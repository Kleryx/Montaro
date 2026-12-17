'use client';

import { Callout } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { AiSearchPanel, type AiRequest } from '@/features/ai-search/AiSearchPanel';
import { MIN_QUERY as AI_MIN_QUERY } from '@/features/ai-search/api';
import { useRouter } from '@/i18n/navigation';

import { MIN_QUERY } from './api';
import { ExactResults } from './ExactResults';
import './search.css';

type Mode = 'exact' | 'ai';

const EXAMPLES = ['one', 'two', 'three', 'five'] as const;

/**
 * `/search?q=…` (and `&ai=1`): the one search page. A field on top, a switch between exact results
 * and Muntaro AI that keeps the question, and under it the results of the chosen mode.
 */
export function SearchPage({ q, ai }: { q: string; ai: boolean }) {
  const t = useTranslations('search');
  const ta = useTranslations('ai-search');
  const router = useRouter();
  const fieldId = useId();
  const notice = useSearchParams().get('notice');
  const mode: Mode = ai ? 'ai' : 'exact';

  const [text, setText] = useState(q);
  const [request, setRequest] = useState<AiRequest | null>(null);
  // The AI half mounts the first time it is shown and then stays (hidden in the other mode), so
  // going back and forth between the two does not ask the AI again.
  const [aiSeen, setAiSeen] = useState(ai);
  useEffect(() => {
    if (ai) setAiSeen(true);
  }, [ai]);
  const counter = useRef(0);
  // The URL changes by hand (the switch) must not start an AI search; arrivals and submits do.
  const switched = useRef(false);
  const armedFor = useRef('');

  useEffect(() => setText(q), [q]);

  const query = q.trim().replace(/\s+/g, ' ');
  useEffect(() => {
    const key = `${ai}|${query}`;
    if (armedFor.current === key) return;
    armedFor.current = key;
    if (switched.current) {
      switched.current = false;
      return;
    }
    if (ai && query.length >= AI_MIN_QUERY) {
      counter.current += 1;
      setRequest({ n: counter.current, q: query, force: false });
    }
  }, [ai, query]);

  const typed = text.trim().replace(/\s+/g, ' ');
  const minimum = mode === 'ai' ? AI_MIN_QUERY : MIN_QUERY;
  const tooShort = typed.length < minimum;

  const hrefOf = (value: string, aiMode: boolean) =>
    `/search?q=${encodeURIComponent(value)}${aiMode ? '&ai=1' : ''}`;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tooShort) return;
    if (mode === 'ai') {
      // The same question again is asked again (the person pressed the button on purpose).
      counter.current += 1;
      armedFor.current = `${true}|${typed}`;
      setRequest({ n: counter.current, q: typed, force: true });
    }
    router.replace(hrefOf(typed, mode === 'ai'));
  }

  function choose(next: Mode) {
    if (next === mode) return;
    switched.current = true;
    router.replace(hrefOf(typed, next === 'ai'));
  }

  const options: { value: Mode; label: string }[] = [
    { value: 'exact', label: t('page.exact') },
    { value: 'ai', label: t('page.ai') },
  ];

  return (
    <div className="mx-auto max-w-page-wide space-y-5 py-2">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold text-balance">{t('title')}</h1>
        <p className="text-text-muted">{ta('disclaimer')}</p>
      </header>

      {notice === 'ai-unavailable' ? (
        <div role="status">
          <Callout variant="info" title={ta('fallbackNotice')} />
        </div>
      ) : null}

      <form onSubmit={submit} role="search" className="space-y-3">
        <div className="mt-ring rounded-2xl" data-breathe={typed !== '' ? 'true' : 'false'}>
          <div className="flex items-center gap-2 rounded-2xl bg-surface p-1.5 ps-4 shadow-sm">
            <label htmlFor={fieldId} className="sr-only">
              {mode === 'ai' ? ta('label') : t('label')}
            </label>
            <input
              id={fieldId}
              type="search"
              value={text}
              maxLength={300}
              autoComplete="off"
              enterKeyHint="search"
              onChange={(event) => setText(event.target.value)}
              placeholder={mode === 'ai' ? t('palette.placeholder') : t('placeholder')}
              className="min-h-12 min-w-0 flex-1 bg-transparent text-lg text-text outline-none placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            <button
              type="submit"
              disabled={tooShort}
              className="mt-ease min-h-11 shrink-0 rounded-xl bg-brand px-5 font-semibold text-on-brand disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {t('page.submit')}
            </button>
          </div>
        </div>

        <div
          role="group"
          aria-label={t('page.mode')}
          data-mode={mode}
          className="mt-switch text-sm font-semibold"
        >
          <span aria-hidden="true" className="mt-switch-thumb" />
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => choose(option.value)}
              className="relative z-10 min-h-11 rounded-full px-5 text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {option.label}
            </button>
          ))}
        </div>
        {mode === 'ai' && typed !== '' && tooShort ? (
          <p className="text-sm text-text-muted">{t('page.tooShortAi', { min: AI_MIN_QUERY })}</p>
        ) : null}
      </form>

      {mode === 'exact' ? <ExactResults q={query} /> : null}

      {aiSeen ? (
        <div hidden={mode !== 'ai'} className="space-y-5">
          {request === null ? (
            <div className="space-y-3">
              <p className="text-text-muted">{ta('startPrompt')}</p>
              <p className="text-sm font-medium">{ta('examplesTitle')}</p>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {EXAMPLES.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => setText(ta(`examples.${key}`))}
                      className="mt-ease min-h-11 rounded-full border border-border-strong bg-surface px-4 py-2 text-start hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {ta(`examples.${key}`)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <AiSearchPanel request={request} />
        </div>
      ) : null}
    </div>
  );
}

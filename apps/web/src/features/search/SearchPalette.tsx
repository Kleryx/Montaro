'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useRouter } from '@/i18n/navigation';

import { MIN_QUERY, SEARCH_TYPES, type SearchItem, SUGGESTION_LIMIT } from './api';
import { hitHref } from './hit';
import { looksLikeQuestion } from './question';
import { addRecent, loadRecent } from './recent';
import { isHut, ResultRow } from './ResultRow';
import './search.css';
import { useSearch } from './useSearch';

/** The AI needs at least this many characters (`MIN_QUERY` of `POST /api/v1/ai-search`). */
const AI_MIN = 3;
const DEBOUNCE_MS = 200;
const SUGGESTIONS = ['one', 'two', 'three', 'four'] as const;
const GROUPS = ['trail', 'poi', 'hut', 'area'] as const;
type Group = (typeof GROUPS)[number];

type Option =
  | { kind: 'ai'; id: string }
  | { kind: 'hit'; id: string; item: SearchItem }
  | { kind: 'recent'; id: string; text: string }
  | { kind: 'ask'; id: string; text: string }
  | { kind: 'link'; id: string; href: string; label: string };

function groupOf(item: SearchItem): Group {
  return isHut(item) ? 'hut' : item.type;
}

function useDebounced(value: string): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

/** A small sparkle that twinkles (the gradient is painted through the icon as a mask). */
function Spark({ className = 'size-5' }: { className?: string }) {
  return <span aria-hidden="true" className={`mt-spark shrink-0 ${className}`} />;
}

/**
 * The search of the whole app: one field, exact results while typing and "Ask Montaro AI" as the
 * first row. Opened from the header pill, with `⌘K` / `Ctrl K` or `/`. Keyboard: arrows move,
 * Enter opens, Tab picks the AI row, Escape closes.
 */
export function SearchPalette({ onClose }: { onClose: () => void }) {
  const t = useTranslations('search');
  const ta = useTranslations('ai-search');
  const router = useRouter();
  const base = useId();
  const listId = `${base}-list`;
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [recent, setRecent] = useState<string[]>([]);

  const typed = text.trim().replace(/\s+/g, ' ');
  const debounced = useDebounced(typed);
  const querying = typed.length >= MIN_QUERY;
  const aiAvailable = typed.length >= AI_MIN;
  const waiting = querying && debounced !== typed;
  const search = useSearch(debounced, SEARCH_TYPES, SUGGESTION_LIMIT, true);
  const items = search.data?.items;
  const showHits = querying && !waiting;

  useEffect(() => setRecent(loadRecent()), []);
  useEffect(() => setPicked(null), [text]);

  // A dialog: the page behind does not scroll, and the focus goes back where it was.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        group,
        options: (showHits ? (items ?? []) : [])
          .filter((item) => groupOf(item) === group)
          .map((item): Option => ({ kind: 'hit', id: `${item.type}-${item.id}`, item })),
      })).filter((entry) => entry.options.length > 0),
    [items, showHits],
  );

  const idle: Option[] = useMemo(
    () => [
      ...recent.map((value): Option => ({ kind: 'recent', id: `recent-${value}`, text: value })),
      ...SUGGESTIONS.map(
        (key): Option => ({ kind: 'ask', id: `ask-${key}`, text: ta(`examples.${key}`) }),
      ),
      { kind: 'link', id: 'link-map', href: '/explore', label: t('palette.shortcutMap') },
      { kind: 'link', id: 'link-compare', href: '/compare', label: t('palette.shortcutCompare') },
    ],
    [recent, t, ta],
  );
  const options: Option[] = querying
    ? [...(aiAvailable ? [{ kind: 'ai', id: 'ai' } as Option] : []), ...groups.flatMap((g) => g.options)]
    : idle;

  const aiIndex = options.findIndex((option) => option.kind === 'ai');
  const firstHit = options.findIndex((option) => option.kind === 'hit');
  // The row Enter activates: the AI for a question, else the first exact result.
  const preferred = !querying ? -1 : aiIndex >= 0 && looksLikeQuestion(typed) ? aiIndex : firstHit;
  const selected = picked ?? preferred;
  const activeId = options[selected] ? `${base}-${options[selected].id}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  const go = (path: string) => {
    onClose();
    router.push(path);
  };
  const aiPath = (query: string) => `/search?q=${encodeURIComponent(query)}&ai=1`;
  const choose = (option: Option) => {
    switch (option.kind) {
      case 'recent':
        setText(option.text);
        inputRef.current?.focus();
        return;
      case 'ask':
        addRecent(option.text);
        go(aiPath(option.text));
        return;
      case 'ai':
        addRecent(typed);
        go(aiPath(typed));
        return;
      case 'hit':
        addRecent(typed);
        go(hitHref(option.item));
        return;
      case 'link':
        go(option.href);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length === 0) return;
      const down = event.key === 'ArrowDown';
      setPicked(() => {
        if (selected < 0) return down ? 0 : options.length - 1;
        return (selected + (down ? 1 : -1) + options.length) % options.length;
      });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[selected];
      if (option) choose(option);
      else if (typed.length >= MIN_QUERY) {
        addRecent(typed);
        go(`/search?q=${encodeURIComponent(typed)}`);
      }
    } else if (event.key === 'Tab' && !event.shiftKey && aiIndex >= 0 && selected !== aiIndex) {
      event.preventDefault();
      setPicked(aiIndex);
    }
  };

  // Escape closes; Tab stays inside the dialog.
  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const focusable = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('input, button:not([disabled]), a[href]') ?? [],
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const failed = querying && !waiting && search.isError;
  const empty = querying && !waiting && search.isSuccess && groups.length === 0;
  const announcement = !querying
    ? ''
    : selected === aiIndex && aiIndex >= 0
      ? t('palette.announceAi')
      : search.isSuccess && !waiting
        ? t('palette.announceCount', { count: groups.reduce((n, g) => n + g.options.length, 0) })
        : '';

  const optionClass = (index: number) =>
    `flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 ${
      selected === index
        ? 'bg-surface-muted outline-2 -outline-offset-2 outline-brand'
        : 'hover:bg-surface-muted'
    }`;
  const optionProps = (option: Option, index: number) => ({
    id: `${base}-${option.id}`,
    role: 'option' as const,
    'aria-selected': selected === index,
    // Keyboard use stays in the field (aria-activedescendant); a click must not take its focus.
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onClick: () => choose(option),
  });
  const heading = (id: string, label: string) => (
    <li
      role="presentation"
      id={id}
      className="px-4 pt-3 pb-1 text-xs font-semibold uppercase text-text-muted"
    >
      {label}
    </li>
  );

  const indexOf = (option: Option) => options.findIndex((o) => o.id === option.id);

  const body = (
    <div className="fixed inset-0 z-[70]">
      <div aria-hidden="true" className="mt-palette-backdrop absolute inset-0" onClick={onClose} />
      <div className="relative isolate mx-auto h-full sm:h-auto sm:max-w-2xl sm:pt-[10vh]">
        <div aria-hidden="true" className="mt-aurora hidden sm:block" style={{ inset: '-3rem' }} />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('palette.title')}
          onKeyDown={onPanelKeyDown}
          className="mt-palette-panel relative flex h-full flex-col overflow-hidden shadow-2xl sm:h-auto sm:max-h-[min(36rem,78dvh)] sm:rounded-2xl"
        >
          <div className="p-3">
            <div
              className="mt-ring rounded-xl"
              data-breathe={typed !== '' ? 'true' : 'false'}
            >
              <div className="flex items-center gap-2 rounded-xl bg-surface-muted ps-3">
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="shrink-0 text-text-muted"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <label htmlFor={`${base}-input`} className="sr-only">
                  {t('palette.label')}
                </label>
                <input
                  id={`${base}-input`}
                  ref={inputRef}
                  type="search"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={activeId}
                  autoComplete="off"
                  enterKeyHint="search"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder={t('palette.placeholder')}
                  className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
                />
                <button
                  type="button"
                  aria-label={t('palette.close')}
                  onClick={onClose}
                  className="mt-ease flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-border hover:text-text focus-visible:bg-border focus-visible:text-text focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  >
                    <path d="M7 7l10 10M17 7 7 17" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>

          <ul
            id={listId}
            role="listbox"
            aria-label={t('results')}
            className="m-0 min-h-0 flex-1 list-none overflow-y-auto overscroll-contain p-0 pb-2"
          >
            {querying ? (
              <>
                {aiAvailable
                  ? (() => {
                      const option: Option = { kind: 'ai', id: 'ai' };
                      const index = indexOf(option);
                      return (
                        <li
                          {...optionProps(option, index)}
                          className={`mt-ask-row mx-2 rounded-xl ${optionClass(index)}`}
                        >
                          <Spark className="size-6" />
                          <span className="flex min-w-0 flex-col">
                            <span className="font-semibold text-text">{t('palette.ask')}</span>
                            <span className="truncate text-sm text-text-muted">
                              {t('palette.askDetail', { q: typed })}
                            </span>
                          </span>
                        </li>
                      );
                    })()
                  : null}
                {waiting ? (
                  <li role="presentation" className="px-4 py-2 text-sm text-text-muted">
                    <span className="mt-shimmer">{t('loading')}</span>
                  </li>
                ) : null}
                {failed ? (
                  <li role="presentation" className="px-4 py-2 text-sm">
                    <span role="alert">{t('error')}</span>{' '}
                    <button
                      type="button"
                      className="min-h-11 px-2 underline"
                      onClick={() => void search.refetch()}
                    >
                      {t('retry')}
                    </button>
                  </li>
                ) : null}
                {empty ? (
                  <li role="presentation" className="px-4 py-2 text-sm text-text-muted">
                    {t('noResults', { q: typed })}
                  </li>
                ) : null}
                {groups.map(({ group, options: rows }) => (
                  <li key={group} role="presentation">
                    <ul role="group" aria-labelledby={`${base}-g-${group}`} className="m-0 list-none p-0">
                      {heading(`${base}-g-${group}`, t(`groups.${group}`))}
                      {rows.map((option) => (
                        <li
                          key={option.id}
                          {...optionProps(option, indexOf(option))}
                          className={optionClass(indexOf(option))}
                        >
                          {option.kind === 'hit' ? (
                            <ResultRow item={option.item} highlight={typed} />
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </>
            ) : (
              <>
                {recent.length > 0 ? (
                  <li role="presentation">
                    <ul role="group" aria-labelledby={`${base}-g-recent`} className="m-0 list-none p-0">
                      {heading(`${base}-g-recent`, t('recentTitle'))}
                      {idle
                        .filter((option) => option.kind === 'recent')
                        .map((option) => (
                          <li
                            key={option.id}
                            {...optionProps(option, indexOf(option))}
                            className={optionClass(indexOf(option))}
                          >
                            {option.kind === 'recent' ? option.text : null}
                          </li>
                        ))}
                    </ul>
                  </li>
                ) : null}
                <li role="presentation">
                  <ul role="group" aria-labelledby={`${base}-g-ask`} className="m-0 list-none p-0">
                    {heading(`${base}-g-ask`, t('palette.suggestedTitle'))}
                    {idle
                      .filter((option) => option.kind === 'ask')
                      .map((option) => (
                        <li
                          key={option.id}
                          {...optionProps(option, indexOf(option))}
                          className={optionClass(indexOf(option))}
                        >
                          <Spark className="size-4" />
                          {option.kind === 'ask' ? option.text : null}
                        </li>
                      ))}
                  </ul>
                </li>
                <li role="presentation">
                  <ul role="group" aria-labelledby={`${base}-g-links`} className="m-0 list-none p-0">
                    {heading(`${base}-g-links`, t('palette.shortcutsTitle'))}
                    {idle
                      .filter((option) => option.kind === 'link')
                      .map((option) => (
                        <li
                          key={option.id}
                          {...optionProps(option, indexOf(option))}
                          className={optionClass(indexOf(option))}
                        >
                          {option.kind === 'link' ? option.label : null}
                        </li>
                      ))}
                  </ul>
                </li>
              </>
            )}
          </ul>

          <p className="hidden border-t border-border px-4 py-2 text-xs text-text-muted sm:block">
            {t('palette.keys')}
          </p>
        </div>
      </div>
    </div>
  );

  return createPortal(body, document.body);
}

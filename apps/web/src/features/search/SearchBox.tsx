'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';
import { useRouter } from '@/i18n/navigation';

import { MIN_QUERY, SEARCH_TYPES, type SearchItem, type SearchType, SUGGESTION_LIMIT } from './api';
import { hitHref } from './hit';
import { addRecent, loadRecent } from './recent';
import { ResultRow } from './ResultRow';
import { useSearch } from './useSearch';

export const DEBOUNCE_MS = 250;

function useDebounced(value: string, delay = DEBOUNCE_MS): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

type Option =
  { kind: 'hit'; id: string; item: SearchItem } | { kind: 'recent'; id: string; text: string };

/**
 * Search field with suggestions: an ARIA combobox over trails, places and areas. `glass`: the
 * 52 px clear-glass pill of the full-screen map, with the suggestions on a glass sheet.
 */
export function SearchBox({ glass = false }: { glass?: boolean }) {
  const t = useTranslations('search');
  const tone = useGlassTone();
  const glassClass = glassToneClass(tone);
  const router = useRouter();
  const base = useId();
  const listId = `${base}-list`;
  const rootRef = useRef<HTMLDivElement>(null);

  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const online = useOnline();

  const typed = text.trim();
  const debounced = useDebounced(typed);
  const long = typed.length >= MIN_QUERY;
  const search = useSearch(debounced, SEARCH_TYPES, SUGGESTION_LIMIT, online);
  const waiting = long && debounced !== typed;
  const items = search.data?.items;
  const showHits = !waiting && long && online;

  useEffect(() => setRecent(loadRecent()), []);

  const groups = useMemo(
    () =>
      SEARCH_TYPES.map((type) => ({
        type,
        options: (showHits ? (items ?? []) : [])
          .filter((item) => item.type === type)
          .map((item): Option => ({ kind: 'hit', id: `${type}-${item.id}`, item })),
      })).filter((group) => group.options.length > 0),
    [items, showHits],
  );
  const options: Option[] = long
    ? groups.flatMap((g) => g.options)
    : recent.map((value) => ({ kind: 'recent', id: `recent-${value}`, text: value }));

  useEffect(() => setActive(-1), [debounced, text]);

  const go = (path: string) => {
    setOpen(false);
    router.push(path);
  };
  const choose = (option: Option) => {
    if (option.kind === 'recent') {
      setText(option.text);
      setOpen(true);
      return;
    }
    setRecent(addRecent(typed));
    go(hitHref(option.item));
  };
  const submit = () => {
    if (!long) return;
    setRecent(addRecent(typed));
    go(`/search?q=${encodeURIComponent(typed)}`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (options.length === 0) return;
      const down = event.key === 'ArrowDown';
      setActive((current) => {
        if (current < 0) return down ? 0 : options.length - 1;
        return (current + (down ? 1 : -1) + options.length) % options.length;
      });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[active];
      if (option) choose(option);
      else submit();
    } else if (event.key === 'Escape') {
      if (open) event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  const showPanel = open && (long || recent.length > 0);
  const failed = long && online && !waiting && search.isError;
  const empty = long && online && !waiting && search.isSuccess && options.length === 0;
  const activeId = options[active] ? `${base}-${options[active].id}` : undefined;

  const announcement = !long
    ? ''
    : !online
      ? t('offline')
      : failed
        ? t('error')
        : search.isSuccess && !waiting
          ? t('count', { count: options.length })
          : '';

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={`${base}-input`} className="sr-only">
        {t('label')}
      </label>
      <div
        className={
          glass
            ? `${glassClass} flex h-[52px] items-center gap-2.5 rounded-full px-[18px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus`
            : undefined
        }
      >
        {glass ? (
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="shrink-0"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
        ) : null}
        <input
          id={`${base}-input`}
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          placeholder={t('placeholder')}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={
            glass
              ? 'h-full min-w-0 flex-1 bg-transparent text-base text-inherit outline-none placeholder:text-current placeholder:opacity-80'
              : 'min-h-11 w-full rounded-md border border-border bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'
          }
        />
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {showPanel ? (
        <div
          className={
            glass
              ? `${glassClass} mt-glass-sheet absolute z-30 mt-2 w-full overflow-hidden rounded-3xl py-1`
              : 'absolute z-30 mt-1 w-full rounded-md border border-border bg-surface shadow-lg'
          }
        >
          {long && !online ? (
            <p className="px-3 py-2 text-sm text-text-muted">{t('offline')}</p>
          ) : null}
          {failed ? (
            <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>{t('error')}</span>
              <button
                type="button"
                className="min-h-11 px-2 underline"
                onClick={() => void search.refetch()}
              >
                {t('retry')}
              </button>
            </div>
          ) : null}
          {empty ? (
            <p className="px-3 py-2 text-sm text-text-muted">{t('noResults', { q: typed })}</p>
          ) : null}
          {long && waiting ? (
            <p className="px-3 py-2 text-sm text-text-muted">{t('loading')}</p>
          ) : null}

          <ul
            id={listId}
            role="listbox"
            aria-label={t('results')}
            className="max-h-96 overflow-auto"
          >
            {long
              ? groups.map((group) => (
                  <li key={group.type} role="presentation">
                    <ul role="group" aria-labelledby={`${base}-g-${group.type}`}>
                      <li
                        role="presentation"
                        id={`${base}-g-${group.type}`}
                        className="px-3 pt-2 text-xs font-semibold uppercase text-text-muted"
                      >
                        {t(`groups.${group.type as SearchType}`)}
                      </li>
                      {group.options.map((option) => (
                        <OptionItem
                          key={option.id}
                          id={`${base}-${option.id}`}
                          selected={options[active]?.id === option.id}
                          glass={glass}
                          onChoose={() => choose(option)}
                        >
                          {option.kind === 'hit' ? <ResultRow item={option.item} /> : null}
                        </OptionItem>
                      ))}
                    </ul>
                  </li>
                ))
              : recent.length > 0 && (
                  <li role="presentation">
                    <ul role="group" aria-labelledby={`${base}-g-recent`}>
                      <li
                        role="presentation"
                        id={`${base}-g-recent`}
                        className="px-3 pt-2 text-xs font-semibold uppercase text-text-muted"
                      >
                        {t('recentTitle')}
                      </li>
                      {options.map((option) => (
                        <OptionItem
                          key={option.id}
                          id={`${base}-${option.id}`}
                          selected={options[active]?.id === option.id}
                          glass={glass}
                          onChoose={() => choose(option)}
                        >
                          {option.kind === 'recent' ? option.text : null}
                        </OptionItem>
                      ))}
                    </ul>
                  </li>
                )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function OptionItem({
  id,
  selected,
  glass,
  onChoose,
  children,
}: {
  id: string;
  selected: boolean;
  glass: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  // Keyboard use goes through the input (aria-activedescendant), as in the ARIA combobox pattern.
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <li
      id={id}
      role="option"
      aria-selected={selected}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      className={`min-h-11 cursor-pointer px-3 py-2 ${
        glass
          ? selected
            ? 'bg-white/20 outline outline-2 -outline-offset-2 outline-current'
            : 'hover:bg-white/10'
          : selected
            ? 'bg-surface-muted outline outline-2 -outline-offset-2 outline-brand'
            : 'hover:bg-surface-muted'
      }`}
    >
      {children}
    </li>
  );
}

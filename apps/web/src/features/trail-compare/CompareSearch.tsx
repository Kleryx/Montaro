'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { MIN_QUERY } from '@/features/search/api';
import { useSearch } from '@/features/search/useSearch';

import { type CompareColumn, columnName } from './columns';
import { SeriesSwatch, seriesAt } from './palette';
import { MAX_COMPARE } from './selection';

const DEBOUNCE_MS = 250;

/** Search a trail by name and add it to the comparison; the chosen trails can be removed. */
export function CompareSearch({
  columns,
  onAdd,
  onRemove,
}: {
  columns: CompareColumn[];
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
}) {
  const t = useTranslations('trail-compare');
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const full = columns.length >= MAX_COMPARE;
  const search = useSearch(debounced, ['trail']);
  const long = text.trim().length >= MIN_QUERY;
  const waiting = long && debounced !== text.trim();
  const items = (search.data?.items ?? []).filter((item) => item.type === 'trail' && item.slug);
  const chosen = new Set(columns.map((column) => column.slug));

  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  useEffect(() => setActive(-1), [debounced, text]);

  const ready = long && !waiting;
  const failed = ready && search.isError;
  const empty = ready && search.isSuccess && items.length === 0;
  const showPanel = open && (failed || empty || (ready && items.length > 0));
  const activeId = showPanel && items[active] ? `${listId}-${active}` : undefined;

  const choose = (index: number) => {
    const item = items[index];
    const slug = item?.slug;
    if (!slug || chosen.has(slug)) return;
    onAdd(slug);
    setText('');
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!ready || items.length === 0) return;
      const down = event.key === 'ArrowDown';
      setActive((current) => {
        if (current < 0) return down ? 0 : items.length - 1;
        return (current + (down ? 1 : -1) + items.length) % items.length;
      });
    } else if (event.key === 'Enter') {
      if (showPanel) event.preventDefault();
      if (active >= 0) choose(active);
    } else if (event.key === 'Escape') {
      if (showPanel) event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <section aria-labelledby="compare-search-title" className="flex flex-col gap-3">
      <h2 id="compare-search-title" className="text-xl font-semibold">
        {t('search.title')}
      </h2>
      {columns.length > 0 ? (
        <ul aria-label={t('search.chosen')} className="flex flex-wrap gap-2">
          {columns.map((column, index) => (
            <li
              key={column.slug}
              className="flex items-center gap-2 rounded-md border border-border py-1 pl-3 pr-1"
            >
              <SeriesSwatch series={seriesAt(index)} />
              <span className="font-medium">{columnName(column)}</span>
              <Button
                type="button"
                variant="ghost"
                aria-label={t('search.removeAria', { name: columnName(column) })}
                onClick={() => onRemove(column.slug)}
              >
                {t('search.remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <Callout variant="info">{t('toggle.limit')}</Callout>
      ) : (
        <div
          ref={rootRef}
          className="relative max-w-xl"
          onBlur={(event) => {
            if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
        >
          <Input
            label={t('search.label')}
            hint={t('search.hint')}
            type="search"
            value={text}
            autoComplete="off"
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
          {showPanel ? (
            <div className="absolute z-30 mt-1 w-full rounded-md border border-border bg-surface shadow-lg">
              {failed ? (
                <div role="alert" className="px-3 py-2">
                  <Callout variant="critical">{t('search.error')}</Callout>
                </div>
              ) : null}
              {empty ? <p className="px-3 py-2 text-text-muted">{t('search.empty')}</p> : null}
              <ul
                id={listId}
                role="listbox"
                aria-label={t('search.results')}
                className={items.length > 0 ? 'max-h-80 overflow-auto' : 'hidden'}
              >
                {items.map((item, index) => {
                  const already = chosen.has(item.slug as string);
                  const selected = index === active;
                  return (
                    // Keyboard use goes through the input (aria-activedescendant).
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                    <li
                      key={item.id}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={already || undefined}
                      aria-label={t(already ? 'search.addedAria' : 'search.addAria', {
                        name: item.name,
                      })}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => setActive(index)}
                      onClick={() => choose(index)}
                      className={`flex min-h-11 items-center justify-between gap-2 px-3 py-2 ${
                        already ? 'cursor-not-allowed text-text-muted' : 'cursor-pointer'
                      } ${
                        selected
                          ? 'bg-surface-muted outline outline-2 -outline-offset-2 outline-brand'
                          : 'hover:bg-surface-muted'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{item.name}</span>
                        {item.subtitle ? (
                          <span className="block truncate text-sm text-text-muted">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      {already ? <span className="shrink-0 text-sm">{t('search.added')}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

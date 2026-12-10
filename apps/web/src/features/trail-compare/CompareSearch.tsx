'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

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
        <div className="flex max-w-xl flex-col gap-2">
          <Input
            label={t('search.label')}
            hint={t('search.hint')}
            type="search"
            value={text}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
          />
          <div aria-live="polite" className="flex flex-col gap-2">
            {long && !waiting && search.isError ? (
              <Callout variant="critical">{t('search.error')}</Callout>
            ) : null}
            {long && !waiting && search.isSuccess && items.length === 0 ? (
              <p className="text-text-muted">{t('search.empty')}</p>
            ) : null}
            {long && !waiting && items.length > 0 ? (
              <ul aria-label={t('search.results')} className="flex flex-col gap-1">
                {items.map((item) => {
                  const slug = item.slug as string;
                  const already = chosen.has(slug);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-border py-1 pl-3 pr-1"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{item.name}</span>
                        {item.subtitle ? (
                          <span className="block truncate text-sm text-text-muted">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={already}
                        aria-label={t(already ? 'search.addedAria' : 'search.addAria', {
                          name: item.name,
                        })}
                        onClick={() => {
                          onAdd(slug);
                          setText('');
                        }}
                      >
                        {already ? t('search.added') : t('search.add')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

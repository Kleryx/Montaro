'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { searchScope } from './client';
import type { ScopeType } from './schemas';

export interface ScopeChoice {
  id: string;
  name: string;
}

const MIN_QUERY = 2;

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Pick the one area or hut a request is for, from the search results. */
export function ScopeSearch({
  type,
  value,
  onChange,
  error,
}: {
  type: ScopeType;
  value: ScopeChoice | null;
  onChange: (next: ScopeChoice | null) => void;
  error?: string;
}) {
  const t = useTranslations('org-verification');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = value === null && query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['org-verification', 'scope-search', type, query],
    queryFn: ({ signal }) => searchScope(type, query, signal),
    enabled,
  });
  const label = t(type === 'area' ? 'account.form.scopeArea' : 'account.form.scopePoi');

  if (value) {
    return (
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{label}</p>
        <div className="flex flex-wrap items-center gap-3">
          <span>{t('account.form.scopeChosen', { name: value.name })}</span>
          <Button type="button" variant="secondary" onClick={() => onChange(null)}>
            {t('account.form.scopeChange')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        label={label}
        hint={t('account.form.scopeSearchHint', { min: MIN_QUERY })}
        value={text}
        error={error}
        onChange={(event) => setText(event.target.value)}
      />
      {enabled && hits.isError ? (
        <p role="alert" className="text-sm">
          {t('account.form.scopeSearchError')}
        </p>
      ) : null}
      {enabled && hits.data ? (
        hits.data.items.length === 0 ? (
          <p className="text-sm text-text-muted">{t('account.form.scopeNoResults')}</p>
        ) : (
          <ul className="space-y-1">
            {hits.data.items.map((hit) => (
              <li key={hit.id}>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    onChange({ id: hit.id, name: hit.name });
                    setText('');
                  }}
                >
                  <span>
                    {hit.name}
                    {hit.subtitle ? (
                      <span className="block text-sm font-normal text-text-muted">
                        {hit.subtitle}
                      </span>
                    ) : null}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

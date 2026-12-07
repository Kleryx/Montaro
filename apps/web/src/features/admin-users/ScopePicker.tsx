'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { searchScopes } from './client';
import type { Scope } from './schemas';

export interface ScopeChoice extends Scope {
  /** Shown instead of the id when known (picked here); unknown for roles loaded from the API. */
  name?: string;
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

/** The areas or places a role applies to: the chosen ones, and a search to add more. */
export function ScopePicker({
  type,
  chosen,
  onChange,
}: {
  type: 'area' | 'poi';
  chosen: ScopeChoice[];
  onChange: (next: ScopeChoice[]) => void;
}) {
  const t = useTranslations('admin');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['admin', 'scope-search', type, query],
    queryFn: ({ signal }) => searchScopes(type, query, signal),
    enabled,
  });

  const add = (choice: ScopeChoice) => {
    if (!chosen.some((c) => c.id === choice.id)) onChange([...chosen, choice]);
    setText('');
  };

  return (
    <div className="mt-2 ml-9 space-y-2">
      <ul className="space-y-1" aria-label={t(`users.scope.${type}.chosen`)}>
        {chosen.map((choice) => (
          <li key={choice.id} className="flex items-center justify-between gap-2">
            <span>{choice.name ?? t('users.scope.unknownName', { id: choice.id.slice(0, 8) })}</span>
            <Button
              variant="ghost"
              type="button"
              aria-label={t('users.scope.remove', {
                name: choice.name ?? choice.id.slice(0, 8),
              })}
              onClick={() => onChange(chosen.filter((c) => c.id !== choice.id))}
            >
              {t('users.scope.removeShort')}
            </Button>
          </li>
        ))}
      </ul>
      {chosen.length === 0 ? (
        <p className="text-sm text-text-muted">{t(`users.scope.${type}.none`)}</p>
      ) : null}
      <Input
        label={t(`users.scope.${type}.search`)}
        hint={t('users.scope.hint', { min: MIN_QUERY })}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {enabled && hits.isError ? (
        <p role="alert" className="text-sm">
          {t('users.scope.searchError')}
        </p>
      ) : null}
      {enabled && hits.data ? (
        hits.data.items.length === 0 ? (
          <p className="text-sm text-text-muted">{t('users.scope.noResults')}</p>
        ) : (
          <ul className="space-y-1">
            {hits.data.items.map((hit) => (
              <li key={hit.id}>
                <Button
                  variant="secondary"
                  type="button"
                  className="h-auto w-full justify-start py-2 text-left"
                  onClick={() => add({ type, id: hit.id, name: hit.name })}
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

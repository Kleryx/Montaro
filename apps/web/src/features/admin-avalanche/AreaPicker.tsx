'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { searchAreas } from './client';

const MIN_QUERY = 2;

export interface PickedArea {
  id: string;
  name: string | null;
}

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

interface Props {
  areas: PickedArea[];
  onChange: (areas: PickedArea[]) => void;
  error?: string;
}

/** Chooses the areas of a bulletin by search; the chosen ones can be removed one by one. */
export function AreaPicker({ areas, onChange, error }: Props) {
  const t = useTranslations('avalanche');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['admin', 'avalanche', 'area-search', query],
    queryFn: ({ signal }) => searchAreas(query, signal),
    enabled,
  });
  const usable = (hits.data?.items ?? []).filter((hit) => hit.type === 'area');

  return (
    <fieldset className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
      <legend className="px-1 font-semibold">{t('admin.areas.legend')}</legend>
      <p className="text-text-muted">{t('admin.areas.hint')}</p>
      <Input
        type="search"
        label={t('admin.areas.search')}
        hint={t('admin.areas.searchHint')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div aria-live="polite">
        {enabled && hits.isError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {t('admin.areas.searchFailed')}
          </p>
        ) : null}
        {enabled && hits.isSuccess && usable.length === 0 ? (
          <p className="text-text-muted">{t('admin.areas.noResults')}</p>
        ) : null}
        {usable.length > 0 ? (
          <ul className="space-y-1" aria-label={t('admin.areas.results')}>
            {usable.map((hit) => (
              <li key={hit.id}>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    if (!areas.some((area) => area.id === hit.id)) {
                      onChange([...areas, { id: hit.id, name: hit.name }]);
                    }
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
        ) : null}
      </div>
      <div>
        <h3 className="font-semibold">{t('admin.areas.selected')}</h3>
        {areas.length === 0 ? (
          <p className="text-text-muted">{t('admin.areas.none')}</p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-2">
            {areas.map((area) => {
              const name = area.name ?? t('admin.areas.unnamed', { id: area.id.slice(0, 8) });
              return (
                <li key={area.id}>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t('admin.areas.remove', { name })}
                    onClick={() => onChange(areas.filter((item) => item.id !== area.id))}
                  >
                    {name} <span aria-hidden="true">✕</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {error ? (
        <p role="alert" className="font-semibold text-critical-text">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

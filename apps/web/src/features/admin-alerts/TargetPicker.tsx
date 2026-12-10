'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { searchTargets } from './client';

const MIN_QUERY = 2;

export interface Picked {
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

function Search({ kind, onPick }: { kind: 'trail' | 'area'; onPick: (hit: Picked) => void }) {
  const t = useTranslations('admin-alerts');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['admin', 'alerts', 'search', kind, query],
    queryFn: ({ signal }) => searchTargets(query, kind, signal),
    enabled,
  });
  const usable = (hits.data?.items ?? []).filter((hit) => hit.type === kind);
  return (
    <div className="space-y-2">
      <Input
        type="search"
        label={kind === 'trail' ? t('targets.trailSearch') : t('targets.areaSearch')}
        hint={t('targets.searchHint')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div aria-live="polite">
        {enabled && hits.isError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {t('targets.searchFailed')}
          </p>
        ) : null}
        {enabled && hits.isSuccess && usable.length === 0 ? (
          <p className="text-text-muted">{t('targets.noResults')}</p>
        ) : null}
        {usable.length > 0 ? (
          <ul className="space-y-1" aria-label={t('targets.results')}>
            {usable.map((hit) => (
              <li key={hit.id}>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    onPick({ id: hit.id, name: hit.name });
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
    </div>
  );
}

function Chosen({
  label,
  items,
  unnamed,
  onRemove,
}: {
  label: string;
  items: Picked[];
  unnamed: (id: string) => string;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations('admin-alerts');
  return (
    <div>
      <h3 className="font-semibold">{label}</h3>
      {items.length === 0 ? (
        <p className="text-text-muted">{t('targets.none')}</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-2">
          {items.map((item) => {
            const name = item.name ?? unnamed(item.id.slice(0, 8));
            return (
              <li key={item.id}>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={t('targets.remove', { name })}
                  onClick={() => onRemove(item.id)}
                >
                  {name} <span aria-hidden="true">✕</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface Props {
  trails: Picked[];
  areas: Picked[];
  onTrails: (items: Picked[]) => void;
  onAreas: (items: Picked[]) => void;
  error?: string;
}

/** Chooses the trails and areas an alert is linked to, by search. */
export function TargetPicker({ trails, areas, onTrails, onAreas, error }: Props) {
  const t = useTranslations('admin-alerts');
  const add = (list: Picked[], hit: Picked) =>
    list.some((item) => item.id === hit.id) ? list : [...list, hit];
  return (
    <fieldset className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
      <legend className="px-1 font-semibold">{t('targets.legend')}</legend>
      <p className="text-text-muted">{t('targets.hint')}</p>
      <Search kind="trail" onPick={(hit) => onTrails(add(trails, hit))} />
      <Chosen
        label={t('targets.selectedTrails')}
        items={trails}
        unnamed={(id) => t('targets.unnamedTrail', { id })}
        onRemove={(id) => onTrails(trails.filter((item) => item.id !== id))}
      />
      <Search kind="area" onPick={(hit) => onAreas(add(areas, hit))} />
      <Chosen
        label={t('targets.selectedAreas')}
        items={areas}
        unnamed={(id) => t('targets.unnamedArea', { id })}
        onRemove={(id) => onAreas(areas.filter((item) => item.id !== id))}
      />
      {error ? (
        <p role="alert" className="font-semibold text-critical-text">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

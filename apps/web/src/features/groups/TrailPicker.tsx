'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { searchTrails } from './client';

/** Search a trail by name (type, then Enter or the search button) and choose one. */
export function TrailPicker({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const t = useTranslations('groups');
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const hits = useQuery({
    queryKey: ['groups', 'trail-search', submitted],
    queryFn: ({ signal }) => searchTrails(submitted, signal),
    enabled: submitted.trim().length >= 2,
  });

  return (
    <div className="flex flex-col gap-2">
      <Input
        label={t('form.trail')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            setSubmitted(text);
          }
        }}
        hint={t('form.trailHint')}
      />
      <Button variant="secondary" onClick={() => setSubmitted(text)}>
        {t('form.search')}
      </Button>
      {chosen && selectedId ? (
        <p role="status" className="flex flex-wrap items-center gap-2">
          {t('form.chosenTrail', { name: chosen })}
          <Button
            variant="ghost"
            onClick={() => {
              setChosen(null);
              onSelect(null);
            }}
          >
            {t('form.clearTrail')}
          </Button>
        </p>
      ) : null}
      {hits.isError ? <p role="alert">{t('errors.searchFailed')}</p> : null}
      {hits.data && hits.data.items.length === 0 ? (
        <p role="status">{t('form.noResults')}</p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {hits.data?.items.map((hit) => (
          <li key={hit.id}>
            <Button
              variant={selectedId === hit.id ? 'primary' : 'ghost'}
              className="w-full justify-start"
              aria-pressed={selectedId === hit.id}
              onClick={() => {
                setChosen(hit.name);
                onSelect(hit.id);
              }}
            >
              {hit.name}
              {hit.subtitle ? ` · ${hit.subtitle}` : ''}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

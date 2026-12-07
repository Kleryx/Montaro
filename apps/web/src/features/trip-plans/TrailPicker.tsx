'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { searchTrails } from './client';

export function TrailPicker({
  selectedId,
  onSelect,
  error,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  error?: string | undefined;
}) {
  const t = useTranslations('trip-plans');
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const hits = useQuery({
    queryKey: ['trip-plans', 'trail-search', submitted],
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
        error={error}
      />
      <Button variant="secondary" onClick={() => setSubmitted(text)}>
        {t('form.search')}
      </Button>
      {chosen ? <p role="status">{t('form.chosenTrail', { name: chosen })}</p> : null}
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

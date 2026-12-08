'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { searchTrails } from './client';
import type { TrailHit } from './schemas';

const MIN_QUERY = 2;

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Search box for trails (`types=trail`); picking a hit opens its verification form. */
export function TrailSearch({ onPick }: { onPick: (hit: { slug: string; name: string }) => void }) {
  const t = useTranslations('trail-verification');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['admin', 'trail-verification', 'search', query],
    queryFn: ({ signal }) => searchTrails(query, signal),
    enabled,
  });
  const usable = (hits.data?.items ?? []).filter(
    (hit): hit is TrailHit & { slug: string } => hit.type === 'trail' && !!hit.slug,
  );

  return (
    <div className="space-y-2">
      <Input
        type="search"
        label={t('admin.search.label')}
        hint={t('admin.search.hint', { min: MIN_QUERY })}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div aria-live="polite">
        {enabled && hits.isError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {t('admin.search.error')}
          </p>
        ) : null}
        {enabled && hits.isSuccess && usable.length === 0 ? (
          <p className="text-text-muted">{t('admin.search.noResults')}</p>
        ) : null}
        {usable.length > 0 ? (
          <ul className="space-y-1" aria-label={t('admin.search.results')}>
            {usable.map((hit) => (
              <li key={hit.id}>
                <Button
                  variant="secondary"
                  type="button"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    onPick({ slug: hit.slug, name: hit.name });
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

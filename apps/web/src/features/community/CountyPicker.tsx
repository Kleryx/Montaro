'use client';

import { Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { MIN_QUERY } from '@/features/search/api';
import { useSearch } from '@/features/search/useSearch';
import { Button, Icon, Tile } from './ui';

export interface County {
  id: string;
  name: string;
}

const STORAGE_KEY = 'montaro.community.county';

export function readCounty(): County | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === 'object' &&
      typeof (value as County).id === 'string' &&
      typeof (value as County).name === 'string'
    ) {
      return { id: (value as County).id, name: (value as County).name };
    }
  } catch {
    // Storage blocked or damaged: the person just picks again.
  }
  return null;
}

export function saveCounty(county: County | null): void {
  try {
    if (county) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(county));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Not saving is fine; the choice still works for this visit.
  }
}

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/**
 * "In my area" is a county the person names. The position of the device is never read, so nothing
 * about where someone is leaves their phone.
 */
export function CountyPicker({
  county,
  onChange,
}: {
  county: County | null;
  onChange: (county: County | null) => void;
}) {
  const t = useTranslations('community');
  const [text, setText] = useState('');
  const debounced = useDebounced(text.trim(), 300);
  const search = useSearch(debounced, ['area'], 12);
  const counties = (search.data?.items ?? []).filter((item) => item.category === 'county');

  if (county) {
    return (
      <div className="community-card flex flex-wrap items-center justify-between gap-3 p-2.5">
        <p className="inline-flex items-center gap-3 text-sm">
          <Tile icon="pin" tone="trail" size="sm" />
          <span>
            {t('nearby.showing')} <strong>{county.name}</strong>
          </span>
        </p>
        <Button
          variant="secondary"
          size="sm"
          icon={<Icon name="edit" className="size-4" />}
          onClick={() => onChange(null)}
        >
          {t('nearby.change')}
        </Button>
      </div>
    );
  }

  return (
    <div className="community-card flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <Tile icon="pin" tone="trail" />
        <p className="text-sm text-text-muted">{t('nearby.hint')}</p>
      </div>
      <Input
        label={t('nearby.label')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t('nearby.placeholder')}
        autoComplete="off"
      />
      {debounced.length >= MIN_QUERY ? (
        search.isError ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('nearby.searchFailed')}
          </p>
        ) : search.isPending ? (
          <p role="status" className="text-sm text-text-muted">
            {t('nearby.searching')}
          </p>
        ) : counties.length === 0 ? (
          <p role="status" className="text-sm text-text-muted">
            {t('nearby.noResults')}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {counties.map((item) => (
              <li key={item.id}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Icon name="pin" className="size-4" />}
                  onClick={() => onChange({ id: item.id, name: item.name })}
                >
                  {item.name}
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

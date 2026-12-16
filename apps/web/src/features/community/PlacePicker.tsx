'use client';

import { Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { MIN_QUERY, type SearchItem } from '@/features/search/api';
import { useSearch } from '@/features/search/useSearch';
import { Button, Icon, type IconName } from './ui';

export interface PickedPlace {
  kind: 'trail' | 'peak' | 'hut';
  id: string;
  name: string;
}

const HUT_CATEGORIES = new Set(['alpine_hut', 'wilderness_hut']);

/** A search hit as something a post can be about: a trail, a peak or a hut. Other places are left out. */
export function toPlace(item: SearchItem): PickedPlace | null {
  if (item.type === 'trail') return { kind: 'trail', id: item.id, name: item.name };
  if (item.type === 'poi' && item.category === 'peak') {
    return { kind: 'peak', id: item.id, name: item.name };
  }
  if (item.type === 'poi' && item.category && HUT_CATEGORIES.has(item.category)) {
    return { kind: 'hut', id: item.id, name: item.name };
  }
  return null;
}

const PLACE_ICONS: Record<PickedPlace['kind'], IconName> = {
  trail: 'route',
  peak: 'mountain',
  hut: 'hut',
};

/** Looks up a trail, peak or hut by name (with or without diacritics) and keeps the chosen one. */
export function PlacePicker({
  value,
  onChange,
  onlyTrails = false,
  required = false,
  label,
}: {
  value: PickedPlace | null;
  onChange: (place: PickedPlace | null) => void;
  onlyTrails?: boolean;
  required?: boolean;
  label: string;
}) {
  const t = useTranslations('community');
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const types = onlyTrails ? (['trail'] as const) : (['trail', 'poi'] as const);
  const search = useSearch(debounced, types, 10, value === null);
  const places = (search.data?.items ?? [])
    .map(toPlace)
    .filter((place): place is PickedPlace => place !== null && (!onlyTrails || place.kind === 'trail'));

  if (value) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <div className="flex items-center justify-between gap-3 community-inset py-1.5 pr-1.5 pl-3">
          <Icon name={PLACE_ICONS[value.kind]} className="size-5 text-text-muted" />
          <span className="min-w-0 flex-1 truncate">
            <span className="text-xs text-text-muted">{t(`place.${value.kind}`)} · </span>
            <strong>{value.name}</strong>
          </span>
          <Button
            variant="ghost"
            size="sm"
            icon={<Icon name="close" className="size-4" />}
            onClick={() => onChange(null)}
          >
            {t('composer.removePlace')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        label={label}
        required={required}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t(onlyTrails ? 'composer.trailPlaceholder' : 'composer.placePlaceholder')}
        autoComplete="off"
      />
      {debounced.length >= MIN_QUERY ? (
        search.isError ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('composer.placeSearchFailed')}
          </p>
        ) : search.isPending ? (
          <p role="status" className="text-sm text-text-muted">
            {t('nearby.searching')}
          </p>
        ) : places.length === 0 ? (
          <p role="status" className="text-sm text-text-muted">
            {t('composer.noPlaces')}
          </p>
        ) : (
          <ul className="community-card flex max-h-72 flex-col gap-0.5 overflow-y-auto p-1.5">
            {places.map((place) => (
              <li key={`${place.kind}-${place.id}`}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(place);
                    setText('');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <Icon name={PLACE_ICONS[place.kind]} className="size-[18px] text-text-muted" />
                  <span className="min-w-0 flex-1 truncate font-medium">{place.name}</span>
                  <span className="shrink-0 text-xs text-text-muted">{t(`place.${place.kind}`)}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

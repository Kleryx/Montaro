'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { fetchOvernightPlaces, OVERNIGHT_CATEGORIES, type Overnight } from './api';
import { useFormatDistance } from './format';

export function useCategory() {
  const t = useTranslations('trips');
  return (category: string) =>
    (OVERNIGHT_CATEGORIES as readonly string[]).includes(category)
      ? t(`overnight.category.${category as (typeof OVERNIGHT_CATEGORIES)[number]}`)
      : t('overnight.category.other');
}

/**
 * The overnight stop after a day: huts, shelters and camp sites within 2000 m of where the day
 * ends. Montaro books nothing; the fixed note sends the user to the hut.
 */
export function OvernightPicker({
  day,
  end,
  value,
  onChange,
}: {
  day: number;
  /** Where the day ends; `undefined` while its line loads, `null` when it has none. */
  end: [number, number] | null | undefined;
  value: Overnight | null;
  onChange: (value: Overnight | null) => void;
}) {
  const t = useTranslations('trips');
  const category = useCategory();
  const formatDistance = useFormatDistance();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const places = useQuery({
    queryKey: ['trips', 'overnight', end?.[0], end?.[1]],
    queryFn: ({ signal }) => fetchOvernightPlaces(end as [number, number], signal),
    enabled: open && !!end,
  });

  const name = (place: { name: string | null; category: string }) =>
    `${place.name ?? t('overnight.unnamed')} · ${category(place.category)}`;

  let list = null;
  if (open) {
    if (end === null) {
      list = <p>{t('overnight.noEnd')}</p>;
    } else if (end === undefined || places.isPending) {
      list = <p role="status">{t('overnight.loading')}</p>;
    } else if (places.isError) {
      list = (
        <Callout variant="critical" title={t('overnight.loadFailed')}>
          <Button type="button" variant="secondary" onClick={() => void places.refetch()}>
            {t('overnight.retry')}
          </Button>
        </Callout>
      );
    } else if (places.data.length === 0) {
      list = <p>{t('overnight.empty')}</p>;
    } else {
      list = (
        <ul aria-label={t('overnight.listLabel', { day })} className="flex flex-col gap-1">
          {places.data.map((place) => (
            <li key={place.id}>
              <Button
                type="button"
                variant={value?.id === place.id ? 'primary' : 'ghost'}
                aria-pressed={value?.id === place.id}
                className="h-auto min-h-11 w-full justify-start py-2 text-left"
                onClick={() => {
                  onChange({ id: place.id, name: place.name, category: place.category });
                  setOpen(false);
                }}
              >
                {name(place)} ·{' '}
                {t('overnight.distance', { distance: formatDistance(place.distance_m) })}
              </Button>
            </li>
          ))}
        </ul>
      );
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h4 id={headingId} className="text-sm font-semibold">
        {t('overnight.title', { day })}
      </h4>
      <p>{value ? t('overnight.chosen', { name: name(value) }) : t('overnight.none')}</p>
      <p className="text-sm text-text-muted">{t('overnight.check')}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? t('overnight.hide') : value ? t('overnight.change') : t('overnight.choose')}
        </Button>
        {value ? (
          <Button type="button" variant="ghost" onClick={() => onChange(null)}>
            {t('overnight.clear')}
          </Button>
        ) : null}
      </div>
      {list}
    </section>
  );
}

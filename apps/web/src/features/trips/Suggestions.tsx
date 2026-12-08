'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  createDayPlans,
  DEFAULT_SPLIT_HOURS,
  type DayItem,
  fetchOvernightSuggestions,
  type Overnight,
  SPLIT_HOURS,
  suggestSplit,
  type SplitProposal,
  SUGGESTION_RADIUS_M,
} from './api';
import { useFormatDistance, useFormatDuration, useFormatElevation } from './format';
import { useCategory } from './OvernightPicker';

const SPLIT_ERRORS = [
  'elevation_unknown',
  'profile_not_ready',
  'trip_item_not_found',
  'unauthorized',
] as const;

/**
 * "Sugestii de popas": huts, shelters and camp sites within 1000 m of the end of a day, read
 * from the saved trip. Montaro never says a place is open: the fixed note is always shown.
 */
export function OvernightSuggestions({
  tripId,
  day,
  stale,
  value,
  onChange,
}: {
  /** The saved trip; `null` before the first save. */
  tripId: string | null;
  day: number;
  /** The day shown here is no longer the saved day with this number. */
  stale: boolean;
  value: Overnight | null;
  onChange: (value: Overnight) => void;
}) {
  const t = useTranslations('trips');
  const category = useCategory();
  const formatDistance = useFormatDistance();
  const formatElevation = useFormatElevation();
  const [open, setOpen] = useState(false);
  const ready = tripId !== null && !stale;
  const suggestions = useQuery({
    queryKey: ['trips', 'suggestions', tripId, day],
    queryFn: ({ signal }) => fetchOvernightSuggestions(tripId as string, day, signal),
    enabled: open && ready,
  });

  let body = null;
  if (open) {
    if (!ready) {
      body = <p>{t(tripId === null ? 'suggestions.saveFirst' : 'suggestions.saveChanges')}</p>;
    } else if (suggestions.isPending) {
      body = <p role="status">{t('suggestions.loading')}</p>;
    } else if (suggestions.isError) {
      const noEnd = suggestions.error instanceof ApiError && suggestions.error.status === 422;
      body = (
        <Callout
          variant="critical"
          title={t(noEnd ? 'suggestions.noEnd' : 'suggestions.loadFailed')}
        >
          {noEnd ? null : (
            <Button type="button" variant="secondary" onClick={() => void suggestions.refetch()}>
              {t('suggestions.retry')}
            </Button>
          )}
        </Callout>
      );
    } else if (suggestions.data.length === 0) {
      body = <p>{t('suggestions.empty', { distance: formatDistance(SUGGESTION_RADIUS_M) })}</p>;
    } else {
      body = (
        <ul aria-label={t('suggestions.listLabel', { day })} className="flex flex-col gap-1">
          {suggestions.data.map((place) => (
            <li key={place.id}>
              <Button
                type="button"
                variant={value?.id === place.id ? 'primary' : 'ghost'}
                aria-pressed={value?.id === place.id}
                className="h-auto min-h-11 w-full justify-start py-2 text-left"
                onClick={() =>
                  onChange({ id: place.id, name: place.name, category: place.category })
                }
              >
                {place.name ?? t('overnight.unnamed')} · {category(place.category)} ·{' '}
                {t('overnight.distance', { distance: formatDistance(place.distance_m) })} ·{' '}
                {place.ele_m === null
                  ? t('suggestions.eleUnknown')
                  : t('suggestions.ele', { value: formatElevation(place.ele_m) })}
              </Button>
            </li>
          ))}
        </ul>
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="secondary"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? t('suggestions.hide', { day }) : t('suggestions.show', { day })}
      </Button>
      {open ? (
        <>
          {body}
          <p className="text-sm text-text-muted">{t('overnight.check')}</p>
        </>
      ) : null}
    </div>
  );
}

/**
 * "Împarte automat": proposes days for a trip made of one plan or trail. The preview changes
 * nothing; only "Aplică" saves each day as a private plan and hands the new days to the editor.
 */
export function AutoSplit({
  item,
  onApply,
}: {
  item: DayItem;
  onApply: (days: Array<{ item: DayItem; overnight: Overnight | null }>) => void;
}) {
  const t = useTranslations('trips');
  const formatDistance = useFormatDistance();
  const formatDuration = useFormatDuration();
  const formatElevation = useFormatElevation();
  const category = useCategory();
  const queryClient = useQueryClient();
  const hoursId = useId();
  const [hours, setHours] = useState<number>(DEFAULT_SPLIT_HOURS);
  const [proposal, setProposal] = useState<SplitProposal | null>(null);

  const preview = useMutation({
    mutationFn: () => suggestSplit(item, hours),
    onSuccess: setProposal,
  });
  const apply = useMutation({
    mutationFn: (value: SplitProposal) =>
      createDayPlans(value, (day) => `${item.name.slice(0, 90)} – ${t('day.title', { day })}`),
    onSuccess: (days) => {
      void queryClient.invalidateQueries({ queryKey: ['plans'] });
      setProposal(null);
      onApply(days);
    },
  });

  const failure = apply.error ?? preview.error;
  let message: string | null = null;
  if (failure) {
    const code = failure instanceof ApiError ? failure.code : '';
    message = (SPLIT_ERRORS as readonly string[]).includes(code)
      ? t(`split.errors.${code as (typeof SPLIT_ERRORS)[number]}`)
      : t('split.errors.generic');
  }

  return (
    <section aria-labelledby="trip-split" className="flex flex-col gap-3">
      <h2 id="trip-split" className="text-xl font-semibold">
        {t('split.title')}
      </h2>
      <p className="text-sm text-text-muted">{t('split.description')}</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={hoursId} className="text-sm font-medium">
            {t('split.hours')}
          </label>
          <select
            id={hoursId}
            value={hours}
            onChange={(event) => {
              setHours(Number(event.target.value));
              setProposal(null);
            }}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {SPLIT_HOURS.map((value) => (
              <option key={value} value={value}>
                {t('split.hoursOption', { hours: value })}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={preview.isPending || apply.isPending}
          onClick={() => {
            apply.reset();
            preview.mutate();
          }}
        >
          {preview.isPending ? t('split.loading') : t('split.button')}
        </Button>
      </div>

      {proposal ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3">
          <h3 className="text-base font-semibold">{t('split.previewTitle')}</h3>
          <ol aria-label={t('split.previewLabel')} className="flex flex-col gap-2">
            {proposal.days.map((day) => (
              <li key={day.day_number}>
                <strong>{t('day.title', { day: day.day_number })}</strong>:{' '}
                {formatDistance(day.length_m)} · {formatDuration(day.duration_s)} ·{' '}
                {t('split.ascent', { value: formatElevation(day.ascent_m) })} ·{' '}
                {day.overnight_poi
                  ? t('split.overnight', {
                      name: `${day.overnight_poi.name ?? t('overnight.unnamed')} · ${category(day.overnight_poi.category)}`,
                    })
                  : t('split.noOvernight')}
              </li>
            ))}
          </ol>
          <p className="text-sm text-text-muted">{t('overnight.check')}</p>
          <p className="text-sm text-text-muted">{t('split.applyNote')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={apply.isPending} onClick={() => apply.mutate(proposal)}>
              {apply.isPending ? t('split.applying') : t('split.apply')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={apply.isPending}
              onClick={() => setProposal(null)}
            >
              {t('split.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p role="alert" className="font-medium text-critical-text">
          {message}
        </p>
      ) : null}
    </section>
  );
}

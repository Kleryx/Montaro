'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** Number and unit kept apart, for `StatTile`. */
export interface Measure {
  value: string;
  unit: string;
}

/** Distances: metres under one kilometre, kilometres with one decimal above. */
export function useDistance(): (meters: number) => Measure {
  const t = useTranslations('activities');
  const format = useFormatter();
  return useCallback(
    (meters: number) =>
      meters < 1000
        ? { value: format.number(Math.round(meters)), unit: t('units.m') }
        : {
            value: format.number(meters / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
            unit: t('units.km'),
          },
    [t, format],
  );
}

export function useElevation(): (meters: number) => Measure {
  const t = useTranslations('activities');
  const format = useFormatter();
  return useCallback(
    (meters: number) => ({ value: format.number(Math.round(meters)), unit: t('units.m') }),
    [t, format],
  );
}

/** "4 h 30 min" or "45 min". */
export function useDuration(): (seconds: number) => string {
  const t = useTranslations('activities');
  return useCallback(
    (seconds: number) => {
      const total = Math.round(seconds / 60);
      const hours = Math.floor(total / 60);
      const minutes = total % 60;
      return hours > 0 ? t('units.hours', { hours, minutes }) : t('units.minutes', { minutes });
    },
    [t],
  );
}

/** The whole measure as one string, e.g. "12,4 km". */
export function joined({ value, unit }: Measure): string {
  return `${value} ${unit}`;
}

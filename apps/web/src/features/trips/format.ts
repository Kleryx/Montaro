'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** "850 m" under a kilometre, "12,4 km" from one kilometre up. */
export function useFormatDistance(): (meters: number) => string {
  const t = useTranslations('trips');
  const format = useFormatter();
  return useCallback(
    (meters: number) =>
      meters < 1000
        ? t('totals.m', { value: format.number(Math.round(meters)) })
        : t('totals.km', {
            value: format.number(meters / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          }),
    [t, format],
  );
}

/** "850 m" or "2.505 m" for heights. */
export function useFormatElevation(): (meters: number) => string {
  const t = useTranslations('trips');
  const format = useFormatter();
  return useCallback(
    (meters: number) => t('totals.m', { value: format.number(Math.round(meters)) }),
    [t, format],
  );
}

/** "4 h 30 min" or "45 min". */
export function useFormatDuration(): (seconds: number) => string {
  const t = useTranslations('trips');
  return useCallback(
    (seconds: number) => {
      const total = Math.round(seconds / 60);
      const hours = Math.floor(total / 60);
      const minutes = total % 60;
      return hours > 0 ? t('totals.hours', { hours, minutes }) : t('totals.minutes', { minutes });
    },
    [t],
  );
}

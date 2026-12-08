'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { splitDuration } from '@/features/trail-page/format';

import { fetchRunning, runningKey } from './api';

/** Average pace as minutes and seconds per kilometre, or null when it cannot be computed. */
function pace(
  durationS: number,
  lengthM: number | null,
): { minutes: number; seconds: number } | null {
  if (!lengthM || lengthM <= 0) return null;
  const total = Math.round(durationS / (lengthM / 1000));
  return { minutes: Math.floor(total / 60), seconds: total % 60 };
}

/**
 * The indicative trail-running time and average pace. Renders nothing while loading, on error or
 * when the estimate is unknown: it never shows a value that is not there.
 */
export function RunningSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-running');
  const query = useQuery({
    queryKey: runningKey(trail.slug),
    queryFn: ({ signal }) => fetchRunning(trail.slug, signal),
    retry: false,
  });
  const data = query.data;
  if (!data || data.durationS === null) return null;

  const { hours, minutes } = splitDuration(data.durationS);
  const duration =
    hours > 0 ? t('duration.hoursMinutes', { hours, minutes }) : t('duration.minutes', { minutes });
  const p = pace(data.durationS, data.lengthM);

  return (
    <section aria-labelledby="trail-running-title" className="flex flex-col gap-1">
      <h2 id="trail-running-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p>
        {p
          ? t('summary', {
              duration,
              pace: `${p.minutes}:${String(p.seconds).padStart(2, '0')}`,
            })
          : t('summaryNoPace', { duration })}
      </p>
    </section>
  );
}

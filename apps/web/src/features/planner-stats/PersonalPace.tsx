'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { splitDuration } from '@/features/trail-page/format';
import { apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';

export const paceSchema = z.object({
  factor: z.number().nullable(),
  based_on: z.number(),
  activity_type: z.string(),
});

export const fetchPace = (activityType: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/me/pace?activity_type=${encodeURIComponent(activityType)}`, {
    schema: paceSchema,
    signal,
  });

function formatDuration(seconds: number): string {
  const { hours, minutes } = splitDuration(seconds);
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

/** The user's own estimate, shown in addition to the DIN 33466 one, never instead of it. */
export function PersonalPace({
  durationS,
  activityType,
}: {
  durationS: number | null;
  activityType: string;
}) {
  const t = useTranslations('planner-stats');
  const { status } = useSession();
  const enabled = status === 'authenticated' && durationS !== null;
  const query = useQuery({
    queryKey: ['me', 'pace', activityType],
    queryFn: ({ signal }) => fetchPace(activityType, signal),
    enabled,
  });

  if (!enabled || durationS === null || query.isPending) return null;
  if (query.isError) {
    return (
      <p role="alert" className="text-sm text-error">
        {t('personalError')}
      </p>
    );
  }
  const { factor, based_on } = query.data;
  if (factor === null) {
    return <p className="text-sm text-text-muted">{t('personalNotEnough')}</p>;
  }
  return (
    <p className="text-sm">
      {t('personalEstimate', {
        duration: formatDuration(Math.round(durationS * factor)),
        count: based_on,
      })}
    </p>
  );
}

'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { fetchRecords, recordsKey } from './api';

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The user's own times on the trail of an activity; hidden when no trail was recognized. */
export function RecordsSection({ activityId }: { activityId: string }) {
  const t = useTranslations('personal-records');
  const query = useQuery({
    queryKey: recordsKey(activityId),
    queryFn: ({ signal }) => fetchRecords(activityId, signal),
  });

  if (query.isPending) return <Skeleton className="h-16" label={t('loading')} />;
  if (query.isError) {
    return (
      <Callout variant="critical" title={t('loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  }
  const data = query.data;
  if (data.trail === null || data.rank_among_own === null || data.this_moving_time_s === null) return null;

  const first = data.previous_best_s === null;
  return (
    <section aria-labelledby="records-title" data-slot="personal-records" className="flex flex-col gap-2">
      <h2 id="records-title" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('trail', { name: data.trail.name })}</p>
      <p>{first ? t('first') : t('rank', { rank: data.rank_among_own, total: data.total_on_trail })}</p>
      <ul className="list-disc pl-5 text-sm">
        <li>{t('thisTime', { time: clock(data.this_moving_time_s) })}</li>
        {data.best_moving_time_s !== null && <li>{t('bestTime', { time: clock(data.best_moving_time_s) })}</li>}
        {data.previous_best_s !== null && <li>{t('previousBest', { time: clock(data.previous_best_s) })}</li>}
      </ul>
      <p className="text-sm text-text-muted">{t('private')}</p>
    </section>
  );
}

'use client';

import { Callout, Skeleton, Switch } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { trailHeatOptInKey, fetchTrailHeatOptIn, setTrailHeatOptIn } from './client';

/** The switch (off by default) that lets the user's activities count, anonymously, in the most walked trails layer (#717). */
export function TrailHeatOptIn() {
  const t = useTranslations('account-privacy');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const current = useQuery({
    queryKey: trailHeatOptInKey,
    queryFn: ({ signal }) => fetchTrailHeatOptIn(signal),
  });
  const change = useMutation({
    mutationFn: setTrailHeatOptIn,
    onSuccess: (data) => {
      setFailed(false);
      queryClient.setQueryData(trailHeatOptInKey, data);
    },
    onError: () => setFailed(true),
  });
  return (
    <section aria-labelledby="trail-heat-heading" className="flex max-w-xl flex-col gap-3">
      <h2 id="trail-heat-heading" className="text-xl font-semibold">
        {t('trailHeatOptIn.heading')}
      </h2>
      <p>{t('trailHeatOptIn.explanation', { min: 10 })}</p>
      {current.isPending ? <Skeleton className="h-11" label={t('trailHeatOptIn.loading')} /> : null}
      {current.isError ? <Callout variant="critical" title={t('trailHeatOptIn.loadError')} /> : null}
      {current.isSuccess ? (
        <Switch
          label={t('trailHeatOptIn.label')}
          checked={current.data.enabled}
          disabled={change.isPending}
          onCheckedChange={(enabled) => change.mutate(enabled)}
        />
      ) : null}
      {failed ? <Callout variant="critical" title={t('trailHeatOptIn.saveError')} /> : null}
    </section>
  );
}

'use client';

import { Callout, Skeleton, Switch } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { aggregateOptInKey, fetchAggregateOptIn, setAggregateOptIn } from './client';

/** The switch that lets the user's activities count, anonymously, in park statistics. */
export function AggregateOptIn() {
  const t = useTranslations('park-insights');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const current = useQuery({
    queryKey: aggregateOptInKey,
    queryFn: ({ signal }) => fetchAggregateOptIn(signal),
  });
  const change = useMutation({
    mutationFn: setAggregateOptIn,
    onSuccess: (data) => {
      setFailed(false);
      queryClient.setQueryData(aggregateOptInKey, data);
    },
    onError: () => setFailed(true),
  });
  return (
    <section aria-labelledby="aggregate-heading" className="flex max-w-xl flex-col gap-3">
      <h2 id="aggregate-heading" className="text-xl font-semibold">
        {t('optIn.heading')}
      </h2>
      <p>{t('optIn.explanation', { min: 10 })}</p>
      {current.isPending ? <Skeleton className="h-11" label={t('optIn.loading')} /> : null}
      {current.isError ? <Callout variant="critical" title={t('optIn.loadError')} /> : null}
      {current.isSuccess ? (
        <Switch
          label={t('optIn.label')}
          checked={current.data.enabled}
          disabled={change.isPending}
          onCheckedChange={(enabled) => change.mutate(enabled)}
        />
      ) : null}
      {failed ? <Callout variant="critical" title={t('optIn.saveError')} /> : null}
    </section>
  );
}

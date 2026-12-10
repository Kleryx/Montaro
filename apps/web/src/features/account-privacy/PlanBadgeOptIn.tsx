'use client';

import { Callout, Skeleton, Switch } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { planBadgeOptInKey, fetchPlanBadgeOptIn, setPlanBadgeOptIn } from './client';

/** The switch (off by default) that shows the user's plan badge to other people (#744). */
export function PlanBadgeOptIn() {
  const t = useTranslations('account-privacy');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const current = useQuery({
    queryKey: planBadgeOptInKey,
    queryFn: ({ signal }) => fetchPlanBadgeOptIn(signal),
  });
  const change = useMutation({
    mutationFn: setPlanBadgeOptIn,
    onSuccess: (data) => {
      setFailed(false);
      queryClient.setQueryData(planBadgeOptInKey, data);
    },
    onError: () => setFailed(true),
  });
  return (
    <section aria-labelledby="plan-badge-heading" className="flex max-w-xl flex-col gap-3">
      <h2 id="plan-badge-heading" className="text-xl font-semibold">
        {t('planBadgeOptIn.heading')}
      </h2>
      <p>{t('planBadgeOptIn.explanation')}</p>
      {current.isPending ? <Skeleton className="h-11" label={t('planBadgeOptIn.loading')} /> : null}
      {current.isError ? <Callout variant="critical" title={t('planBadgeOptIn.loadError')} /> : null}
      {current.isSuccess ? (
        <Switch
          label={t('planBadgeOptIn.label')}
          checked={current.data.enabled}
          disabled={change.isPending}
          onCheckedChange={(enabled) => change.mutate(enabled)}
        />
      ) : null}
      {failed ? <Callout variant="critical" title={t('planBadgeOptIn.saveError')} /> : null}
    </section>
  );
}

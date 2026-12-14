'use client';

import { Button } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

import { AlertCard } from '@/features/alerts/AlertCard';
import { fetchTrailAlerts, isActive, sortBySeverity, trailAlertsKey } from '@/features/alerts/api';
import type { TrailDetail } from '@/features/trail-page/api';
import { TRAIL_ALERTS_ANCHOR } from '@/features/trail-page/TrailAlertWarning';

/**
 * The official alerts that apply to the trail, most severe first. With no alerts it says so, and
 * that this does not mean the trail is free of hazards; when loading fails it says that too.
 */
export function AlertsBanner({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('alerts');
  const query = useQuery({
    queryKey: trailAlertsKey(trail.slug),
    queryFn: ({ signal }) => fetchTrailAlerts(trail.slug, signal),
    retry: false,
  });
  const alerts = useMemo(
    () => sortBySeverity((query.data ?? []).filter((alert) => isActive(alert))),
    [query.data],
  );

  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-text-muted">
        {t('banner.loading')}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-text">
        <p>{t('banner.failed')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('banner.retry')}
        </Button>
      </div>
    );
  }
  if (alerts.length === 0) {
    return <p className="text-sm text-text-muted">{t('banner.none')}</p>;
  }
  return (
    <section
      id={TRAIL_ALERTS_ANCHOR}
      aria-label={t('banner.heading')}
      className="flex scroll-mt-24 flex-col gap-3"
    >
      {alerts.map((alert) => (
        <AlertCard key={alert.id} alert={alert} />
      ))}
    </section>
  );
}

'use client';

import { Button, EmptyState, FilterChip, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { AlertCard } from './AlertCard';
import { AlertsMap } from './AlertsMap';
import {
  ALERT_TYPES,
  type AlertType,
  alertsKey,
  fetchActiveAlerts,
  isActive,
  sortBySeverity,
} from './api';

/** `/safety/alerts`: every active official alert on a map and in a list, filterable by type. */
export function AlertsPage() {
  const t = useTranslations('alerts');
  const [selected, setSelected] = useState<ReadonlySet<AlertType>>(new Set());
  const query = useQuery({
    queryKey: alertsKey,
    queryFn: ({ signal }) => fetchActiveAlerts(signal),
    retry: false,
  });

  const active = useMemo(
    () => sortBySeverity((query.data ?? []).filter((alert) => isActive(alert))),
    [query.data],
  );
  const shown = useMemo(
    () => (selected.size === 0 ? active : active.filter((alert) => selected.has(alert.type))),
    [active, selected],
  );
  const counts = useMemo(() => {
    const result = new Map<AlertType, number>();
    for (const alert of active) result.set(alert.type, (result.get(alert.type) ?? 0) + 1);
    return result;
  }, [active]);
  const types = ALERT_TYPES.filter((type) => counts.has(type));

  function toggle(type: AlertType, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(type);
    else next.delete(type);
    setSelected(next);
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-text">{t('title')}</h1>
        <p className="text-text-muted">{t('intro')}</p>
      </header>

      <div
        role="region"
        aria-label={t('page.mapLabel')}
        className="h-[45dvh] min-h-64 overflow-hidden rounded-md border border-border-strong"
      >
        <AlertsMap alerts={shown} />
      </div>

      {query.isPending ? (
        <Skeleton className="h-24 w-full" label={t('page.loading')} />
      ) : query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-text">
          <p>{t('page.failed')}</p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('page.retry')}
          </Button>
        </div>
      ) : active.length === 0 ? (
        <EmptyState title={t('page.empty')} headingLevel={2} illustration="/illustrations/reports.svg" />
      ) : (
        <>
          <div role="group" aria-label={t('page.filtersLabel')} className="flex flex-wrap gap-2">
            <FilterChip
              label={t('page.all')}
              count={active.length}
              selected={selected.size === 0}
              onSelectedChange={() => setSelected(new Set())}
            />
            {types.map((type) => (
              <FilterChip
                key={type}
                label={t(`types.${type}`)}
                count={counts.get(type)}
                selected={selected.has(type)}
                onSelectedChange={(on) => toggle(type, on)}
              />
            ))}
          </div>
          <p role="status" className="text-sm text-text-muted">
            {t('page.count', { count: shown.length })}
          </p>
          <section aria-label={t('page.listLabel')} className="flex flex-col gap-3">
            {shown.length === 0 ? (
              <EmptyState title={t('page.emptyFiltered')} headingLevel={2} illustration="/illustrations/search.svg" />
            ) : (
              shown.map((alert) => <AlertCard key={alert.id} alert={alert} />)
            )}
          </section>
        </>
      )}
    </div>
  );
}

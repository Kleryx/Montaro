'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { AlertCard } from '@/features/alerts/AlertCard';
import { type Alert, fetchTrailAlerts, isActive, sortBySeverity } from '@/features/alerts/api';
import { fetchSavedPage } from '@/features/saved-trails/api';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

/** How many saved trails are checked for alerts; the rest are on the alerts page. */
const MAX_TRAILS = 10;
const MAX_SHOWN = 3;

async function loadSavedAlerts(signal: AbortSignal): Promise<{ trails: number; alerts: Alert[] }> {
  const saved = await fetchSavedPage(null, signal);
  const slugs = saved.items.map((item) => item.trail.slug).slice(0, MAX_TRAILS);
  const lists = await Promise.all(slugs.map((slug) => fetchTrailAlerts(slug, signal)));
  const byId = new Map<string, Alert>();
  for (const alert of lists.flat()) if (isActive(alert)) byId.set(alert.id, alert);
  return { trails: slugs.length, alerts: sortBySeverity([...byId.values()]) };
}

/**
 * Active official alerts for the trails the user saved. Hidden for visitors who are not signed in
 * (the API answers 401); a failed load is said out loud, never shown as "no alerts".
 */
export function SavedAreaAlerts() {
  const t = useTranslations('emergency');
  const query = useQuery({
    queryKey: ['safety', 'saved-alerts'],
    queryFn: ({ signal }) => loadSavedAlerts(signal),
    retry: false,
  });

  if (query.isError && query.error instanceof ApiError && query.error.status === 401) return null;

  return (
    <section aria-labelledby="saved-alerts-title" className="flex flex-col gap-3">
      <h2 id="saved-alerts-title" className="text-xl font-semibold">
        {t('savedAlerts.title')}
      </h2>
      {query.isPending ? <p role="status">{t('savedAlerts.loading')}</p> : null}
      {query.isError ? (
        <Callout variant="critical" title={t('savedAlerts.failed')}>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {t('savedAlerts.retry')}
          </Button>
        </Callout>
      ) : null}
      {query.data && query.data.trails === 0 ? <p>{t('savedAlerts.noSaved')}</p> : null}
      {query.data && query.data.trails > 0 && query.data.alerts.length === 0 ? (
        <p>{t('savedAlerts.none')}</p>
      ) : null}
      {query.data && query.data.alerts.length > 0 ? (
        <>
          <ul className="flex flex-col gap-3">
            {query.data.alerts.slice(0, MAX_SHOWN).map((alert) => (
              <li key={alert.id}>
                <AlertCard alert={alert} />
              </li>
            ))}
          </ul>
          {query.data.alerts.length > MAX_SHOWN ? (
            <Link
              href="/safety/alerts"
              className="flex min-h-11 items-center font-medium underline underline-offset-2"
            >
              {t('savedAlerts.all', { count: query.data.alerts.length })}
            </Link>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

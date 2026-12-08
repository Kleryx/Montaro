'use client';

import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { errorKey } from './errors';
import { usePlannerStore } from './store';
import { MAX_WAYPOINTS } from './types';

/** Routing progress, the limit notice and the routing errors. */
export function RouteStatus() {
  const t = useTranslations('planner');
  const status = usePlannerStore((state) => state.status);
  const error = usePlannerStore((state) => state.error);
  const notice = usePlannerStore((state) => state.notice);
  const route = usePlannerStore((state) => state.route);
  const retry = usePlannerStore((state) => state.retry);

  let message: string | null = null;
  if (error) {
    const key = errorKey(error);
    message =
      key === 'waypoint_not_snappable' && error.index !== undefined
        ? t('errors.waypoint_not_snappable', { n: error.index + 1 })
        : key === 'waypoint_not_snappable'
          ? t('points.unsnappable')
          : t(`errors.${key}`);
  }

  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-text-muted">
        {status === 'loading' ? t('status.loading') : status === 'ready' ? t('status.ready') : ''}
      </p>
      {notice === 'limit' ? (
        <Callout variant="warning" title={t('limit', { max: MAX_WAYPOINTS })} />
      ) : null}
      {message ? (
        <Callout variant="critical" title={message}>
          <button type="button" onClick={retry} className="min-h-11 underline">
            {t('errors.retry')}
          </button>
        </Callout>
      ) : null}
      {route && route.attribution.length > 0 ? (
        <p className="text-xs text-text-muted">
          {t('attribution', { text: route.attribution.join(', ') })}
        </p>
      ) : null}
    </div>
  );
}

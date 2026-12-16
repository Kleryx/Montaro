'use client';

import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { errorKey, failedPoint } from './errors';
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
    const index = failedPoint(error);
    if (key === 'waypoint_not_snappable' || key === 'invalid_point') {
      message =
        index !== undefined
          ? t(`errors.${key}`, { n: index + 1 })
          : t(key === 'invalid_point' ? 'errors.unknown' : 'points.unsnappable');
    } else {
      message = t(`errors.${key}`);
    }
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

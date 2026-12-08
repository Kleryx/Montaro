'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { formatCoordinates, markerLabel } from './coords';
import { usePlannerStore } from './store';

/** The accessible alternative to the map: the points in order, with up, down and delete. */
export function WaypointList() {
  const t = useTranslations('planner');
  const waypoints = usePlannerStore((state) => state.waypoints);
  const error = usePlannerStore((state) => state.error);
  const reorderWaypoint = usePlannerStore((state) => state.reorderWaypoint);
  const removeWaypoint = usePlannerStore((state) => state.removeWaypoint);

  if (waypoints.length === 0) {
    return <p className="text-text-muted">{t('points.empty')}</p>;
  }
  const total = waypoints.length;
  const unsnappable = error?.code === 'waypoint_not_snappable' ? error.index : undefined;

  return (
    <ol
      aria-label={t('points.heading')}
      className="divide-y divide-border rounded-md border border-border"
    >
      {waypoints.map((point, index) => {
        const n = index + 1;
        const failed = unsnappable === index;
        return (
          <li key={point.id} className="space-y-2 p-3" data-testid={`waypoint-${n}`}>
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  failed ? 'bg-critical-strong text-on-critical-strong' : 'bg-brand text-on-brand'
                }`}
              >
                {failed ? '!' : markerLabel(index, total)}
              </span>
              <div className="min-w-0">
                <p className="font-medium">{t('points.item', { n })}</p>
                <p className="text-sm text-text-muted">{formatCoordinates(point)}</p>
                {failed ? (
                  <p className="text-sm font-medium text-critical-text">
                    {t('points.unsnappable')}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={index === 0}
                aria-label={t('points.upFor', { n })}
                onClick={() => reorderWaypoint(index, index - 1)}
              >
                {t('points.up')}
              </Button>
              <Button
                variant="secondary"
                disabled={index === total - 1}
                aria-label={t('points.downFor', { n })}
                onClick={() => reorderWaypoint(index, index + 1)}
              >
                {t('points.down')}
              </Button>
              <Button
                variant="secondary"
                aria-label={t('points.removeFor', { n })}
                onClick={() => removeWaypoint(point.id)}
              >
                {t('points.remove')}
              </Button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

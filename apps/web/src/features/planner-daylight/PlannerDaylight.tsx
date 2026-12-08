'use client';

import { useTranslations } from 'next-intl';

import { usePlannerStore } from '@/features/planner/store';
import { DaylightPanel } from '@/features/trail-daylight/DaylightPanel';

/**
 * Slot of the planner panel: daylight for the planned route, from its first waypoint.
 * It takes no props and reads `usePlannerStore`.
 */
export function PlannerDaylight() {
  const t = useTranslations('daylight');
  const first = usePlannerStore((state) => state.waypoints[0]);
  const durationS = usePlannerStore((state) => state.route?.stats.duration_s ?? null);
  if (!first) return <p className="text-sm text-text-muted">{t('plannerEmpty')}</p>;
  const point = first.snapped ?? first;
  return (
    <DaylightPanel defaultOffsetDays={1} lat={point.lat} lon={point.lon} durationS={durationS} />
  );
}

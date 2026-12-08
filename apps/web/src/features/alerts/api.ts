import { apiFetch } from '@/lib/api';

import {
  type Alert,
  alertListSchema,
  COVERAGE_BBOX,
  type Severity,
} from '@/features/admin-alerts/schemas';

export type { Alert, AlertType, Severity } from '@/features/admin-alerts/schemas';
export { ALERT_TYPES } from '@/features/admin-alerts/schemas';

export const alertsKey = ['alerts', 'active'] as const;
export const trailAlertsKey = (slug: string) => ['alerts', 'trail', slug] as const;

/** All active alerts inside the covered area (`include_expired=false` is the API default). */
export function fetchActiveAlerts(signal?: AbortSignal): Promise<Alert[]> {
  const params = new URLSearchParams({ bbox: COVERAGE_BBOX.join(',') });
  return apiFetch(`/api/v1/alerts?${params.toString()}`, {
    schema: alertListSchema,
    signal,
  }).then((response) => response.items);
}

/** The active alerts that apply to one trail (linked to it or within 200 m of it). */
export function fetchTrailAlerts(slug: string, signal?: AbortSignal): Promise<Alert[]> {
  const params = new URLSearchParams({ trail_slug: slug });
  return apiFetch(`/api/v1/alerts?${params.toString()}`, {
    schema: alertListSchema,
    signal,
  }).then((response) => response.items);
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** True while the alert is in force: it has started and has not ended (unknown end = still valid). */
export function isActive(alert: Alert, now: Date = new Date()): boolean {
  const from = new Date(alert.valid_from).getTime();
  if (!Number.isNaN(from) && from > now.getTime()) return false;
  if (alert.valid_until === null) return true;
  const until = new Date(alert.valid_until).getTime();
  return Number.isNaN(until) || until > now.getTime();
}

/** Critical first, then warning, then info; newest publication first within a severity. */
export function sortBySeverity(alerts: readonly Alert[]): Alert[] {
  return [...alerts].sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rank !== 0) return rank;
    return (new Date(b.published_at).getTime() || 0) - (new Date(a.published_at).getTime() || 0);
  });
}

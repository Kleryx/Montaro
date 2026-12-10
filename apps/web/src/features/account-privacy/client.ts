import { apiFetch } from '@/lib/api';

import { aggregateOptInSchema, emptySchema, type Radius, zoneSchema, zonesSchema } from './schemas';

export const zonesKey = ['account', 'privacy-zones'] as const;

export function fetchZones(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/privacy-zones', { schema: zonesSchema, signal });
}

export function createZone(input: { label: string; center: [number, number]; radius_m: Radius }) {
  return apiFetch('/api/v1/me/privacy-zones', {
    method: 'POST',
    body: input,
    schema: zoneSchema,
  });
}

export function deleteZone(id: string) {
  // 204 No Content: there is no body to validate.
  return apiFetch(`/api/v1/me/privacy-zones/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export const aggregateOptInKey = ['account', 'aggregate-opt-in'] as const;

export function fetchAggregateOptIn(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/aggregate-opt-in', { schema: aggregateOptInSchema, signal });
}

export function setAggregateOptIn(enabled: boolean) {
  return apiFetch('/api/v1/me/aggregate-opt-in', {
    method: 'PUT',
    body: { enabled },
    schema: aggregateOptInSchema,
  });
}

export const trailHeatOptInKey = ['account', 'trail-heat-opt-in'] as const;

export function fetchTrailHeatOptIn(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/trail-heat-opt-in', { schema: aggregateOptInSchema, signal });
}

export function setTrailHeatOptIn(enabled: boolean) {
  return apiFetch('/api/v1/me/trail-heat-opt-in', {
    method: 'PUT',
    body: { enabled },
    schema: aggregateOptInSchema,
  });
}

export const planBadgeOptInKey = ['account', 'plan-badge-opt-in'] as const;

export function fetchPlanBadgeOptIn(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/plan-badge-opt-in', { schema: aggregateOptInSchema, signal });
}

export function setPlanBadgeOptIn(enabled: boolean) {
  return apiFetch('/api/v1/me/plan-badge-opt-in', {
    method: 'PUT',
    body: { enabled },
    schema: aggregateOptInSchema,
  });
}

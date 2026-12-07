import { apiFetch } from '@/lib/api';

import {
  issuePageSchema,
  type Kind,
  reportSchema,
  runDetailSchema,
  runPageSchema,
  type Severity,
} from './schemas';

const BASE = '/api/v1/admin/imports';

export interface IssueFilters {
  severity: Severity | null;
  code: string | null;
}

export const runsKey = (kind: Kind | null) => ['admin', 'imports', 'runs', kind] as const;
export const runKey = (id: string) => ['admin', 'imports', 'run', id] as const;
export const issuesKey = (id: string, filters: IssueFilters) =>
  ['admin', 'imports', 'issues', id, filters.severity, filters.code] as const;
export const reportKey = (id: string) => ['admin', 'imports', 'report', id] as const;

function withQuery(path: string, params: Record<string, string | null>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function listRuns(kind: Kind | null, cursor: string | null, signal?: AbortSignal) {
  return apiFetch(withQuery(BASE, { kind, cursor }), { schema: runPageSchema, signal });
}

export function getRun(id: string, signal?: AbortSignal) {
  return apiFetch(`${BASE}/${encodeURIComponent(id)}`, { schema: runDetailSchema, signal });
}

export function listIssues(
  id: string,
  filters: IssueFilters,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const path = withQuery(`${BASE}/${encodeURIComponent(id)}/issues`, {
    severity: filters.severity,
    code: filters.code,
    cursor,
  });
  return apiFetch(path, { schema: issuePageSchema, signal });
}

export function getReport(id: string, signal?: AbortSignal) {
  return apiFetch(`${BASE}/${encodeURIComponent(id)}/report`, { schema: reportSchema, signal });
}

const OSM_TYPES: Record<string, 'node' | 'way' | 'relation'> = {
  n: 'node',
  node: 'node',
  w: 'way',
  way: 'way',
  r: 'relation',
  relation: 'relation',
};

/** The OpenStreetMap page of an object, or null when the type is not an OSM element type. */
export function osmLink(type: string | null, id: number | null) {
  const element = type ? OSM_TYPES[type] : undefined;
  if (!element || id === null) return null;
  return { type: element, url: `https://www.openstreetmap.org/${element}/${id}` };
}

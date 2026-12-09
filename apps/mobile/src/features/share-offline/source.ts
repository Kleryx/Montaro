import {
  emitChanged,
  getDatabase,
  getPlanRow,
  getTrailRow,
  upsertPlanRow,
  type ItemKind,
} from '@/features/offline-trails/store';

import type { SharedRoute } from './qr';

function parse(text: string | null): Record<string, unknown> | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toLines(geometry: unknown): number[][][] | null {
  if (!geometry || typeof geometry !== 'object') return null;
  const { type, coordinates } = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(coordinates)) return null;
  const lines = type === 'LineString' ? [coordinates] : type === 'MultiLineString' ? coordinates : null;
  if (!lines) return null;
  const clean = (lines as unknown[])
    .filter((line): line is unknown[] => Array.isArray(line))
    .map((line) =>
      line.filter(
        (p): p is number[] =>
          Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number',
      ),
    )
    .filter((line) => line.length > 0);
  return clean.length > 0 ? clean : null;
}

export interface LocalRoute {
  name: string;
  /** `[lon, lat]` or `[lon, lat, ele]` points, as saved on the phone. */
  lines: number[][][];
}

/**
 * The geometry saved on this phone for a trail or plan. `null` when it was not saved with its
 * geometry yet (for example the trail was never downloaded); the caller says so.
 */
export function readLocalRoute(kind: ItemKind, id: string): LocalRoute | null {
  const db = getDatabase();
  if (kind === 'trail') {
    const row = getTrailRow(db, id);
    if (!row) return null;
    const detail = parse(row.detailJson);
    const lines = detail ? toLines(detail.geometry) : null;
    if (!lines) return null;
    const summary = parse(row.summaryJson);
    const name = [detail?.name, summary?.name].find((n) => typeof n === 'string' && n !== '');
    return { name: typeof name === 'string' ? name : row.slug, lines };
  }
  const row = getPlanRow(db, id);
  if (!row) return null;
  const plan = parse(row.json);
  const lines = plan ? toLines(plan.geometry) : null;
  if (!plan || !lines) return null;
  return { name: typeof plan.name === 'string' && plan.name !== '' ? plan.name : id, lines };
}

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

/**
 * Keeps a received route as a local plan marked `received`. The ascent is not stored: a QR code
 * has no elevation profile, so it stays unknown. Scanning the same code again updates the same plan.
 */
export function saveReceivedPlan(route: SharedRoute, lengthMeters: number, sourceText: string): string {
  const id = `received-${hash(sourceText)}`;
  const json = JSON.stringify({
    id,
    name: route.name,
    received: true,
    stats: { length_m: lengthMeters, ascent_m: null },
    geometry:
      route.lines.length === 1
        ? { type: 'LineString', coordinates: route.lines[0] }
        : { type: 'MultiLineString', coordinates: route.lines },
  });
  upsertPlanRow(getDatabase(), {
    planId: id,
    json,
    offlineStatus: 'none',
    offlinePackNamesJson: '[]',
    dataUpdatedAt: null,
  });
  emitChanged();
  return id;
}

import type { StatusGlyph } from '@/components/ui/StatusIcon';
import type { OfflineStatus } from '@/db';
import type { OfflineItem } from '@/features/offline-trails/useOfflineItems';
import type { PlanSummary, SavedPage } from '@/features/offline-trails/api';

export const STATUS_GLYPH: Record<OfflineStatus, StatusGlyph> = {
  none: '○',
  queued: '…',
  downloading: '↓',
  ready: '✓',
  error: '⚠',
};

export interface SavedEntry {
  kind: 'trail' | 'plan';
  id: string;
  slug: string | null;
  name: string;
  subtitle: string | null;
  retired: boolean;
  item: OfflineItem | null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function ends(from: unknown, to: unknown): string | null {
  const a = text(from);
  const b = text(to);
  return a && b ? `${a} → ${b}` : null;
}

/**
 * Saved trails and plans, newest first as the server lists them, followed by what is only on the
 * phone (for example without internet). Missing names stay empty; nothing is made up.
 */
export function buildEntries(
  items: readonly OfflineItem[],
  serverTrails: SavedPage['items'],
  serverPlans: readonly PlanSummary[],
): SavedEntry[] {
  const local = new Map(items.map((item) => [`${item.kind}:${item.id}`, item]));
  const used = new Set<string>();
  const entries: SavedEntry[] = [];
  for (const { trail } of serverTrails) {
    const key = `trail:${trail.id}`;
    used.add(key);
    entries.push({
      kind: 'trail',
      id: trail.id,
      slug: trail.slug,
      name: trail.name,
      subtitle: ends(trail.from_name, trail.to_name),
      retired: trail.status === 'retired',
      item: local.get(key) ?? null,
    });
  }
  for (const plan of serverPlans) {
    const key = `plan:${plan.id}`;
    used.add(key);
    entries.push({
      kind: 'plan',
      id: plan.id,
      slug: null,
      name: plan.name,
      subtitle: null,
      retired: false,
      item: local.get(key) ?? null,
    });
  }
  for (const item of items) {
    const key = `${item.kind}:${item.id}`;
    if (used.has(key)) continue;
    const json = (item.json ?? {}) as Record<string, unknown>;
    entries.push({
      kind: item.kind,
      id: item.id,
      slug: item.slug,
      name: text(json.name) ?? item.slug ?? item.id,
      subtitle: item.kind === 'trail' ? ends(json.from_name, json.to_name) : null,
      retired: json.status === 'retired',
      item,
    });
  }
  return entries;
}

import type { TrailDetail } from '@/features/trail-page/api';
import type { TrailProfile } from '@/features/trail-profile/api';

export type ColumnState =
  | { kind: 'loading' }
  | { kind: 'ok'; trail: TrailDetail }
  | { kind: 'retired'; name: string | null }
  | { kind: 'missing' }
  | { kind: 'error' };

export interface CompareColumn {
  slug: string;
  state: ColumnState;
  profile: TrailProfile | null;
  profileStatus: 'loading' | 'ok' | 'error';
}

/** The name to show for a column: the trail name when known, else the slug. */
export function columnName(column: CompareColumn): string {
  if (column.state.kind === 'ok') return column.state.trail.name;
  if (column.state.kind === 'retired' && column.state.name) return column.state.name;
  return column.slug;
}

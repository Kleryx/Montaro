export type DiffKind = 'added' | 'removed' | 'changed' | 'same';

export interface DiffRow {
  key: string;
  kind: DiffKind;
  before: unknown;
  after: unknown;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Field-by-field comparison of the `before` and `after` snapshots of an audit entry. */
export function diffSnapshots(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): DiffRow[] {
  const b = before ?? {};
  const a = after ?? {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
  return keys.map((key) => {
    const inBefore = key in b;
    const inAfter = key in a;
    let kind: DiffKind = 'changed';
    if (!inBefore) kind = 'added';
    else if (!inAfter) kind = 'removed';
    else if (same(b[key], a[key])) kind = 'same';
    return { key, kind, before: b[key], after: a[key] };
  });
}

export function show(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

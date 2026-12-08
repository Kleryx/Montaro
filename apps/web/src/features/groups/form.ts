import { MAX_CHECKPOINTS } from './schemas';

export interface GroupFormValues {
  name: string;
  planId: string | null;
  trailId: string | null;
  startAt: string;
  hasPoint: boolean;
  lon: string;
  lat: string;
  label: string;
  notes: string;
}

export type GroupErrors = Partial<Record<keyof GroupFormValues, string>>;

/** Parses a coordinate typed by the user; `null` when it is not a number in range. */
export function parseCoordinate(text: string, max: number): number | null {
  const value = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(value) || Math.abs(value) > max) return null;
  return value;
}

/** Error keys (namespace `groups`, group `validation`) per field; empty when valid. */
export function validateGroup(values: GroupFormValues): GroupErrors {
  const errors: GroupErrors = {};
  const name = values.name.trim();
  if (name.length < 1 || name.length > 80) errors.name = 'name_length';
  if (!values.startAt || Number.isNaN(new Date(values.startAt).getTime())) {
    errors.startAt = 'start_required';
  }
  if (values.planId && values.trailId) errors.trailId = 'plan_or_trail';
  if (values.hasPoint) {
    if (parseCoordinate(values.lon, 180) === null) errors.lon = 'lon_invalid';
    if (parseCoordinate(values.lat, 90) === null) errors.lat = 'lat_invalid';
    const label = values.label.trim();
    if (label.length < 1 || label.length > 80) errors.label = 'label_length';
  }
  if (values.notes.length > 2000) errors.notes = 'notes_length';
  return errors;
}

export interface CheckpointRow {
  key: string;
  name: string;
  lon: string;
  lat: string;
}

export type CheckpointErrors = Record<string, { name?: string; lon?: string; lat?: string }>;

/** Per row (by `key`) error keys for the checkpoint editor, plus `_list` for the whole list. */
export function validateCheckpoints(rows: readonly CheckpointRow[]): {
  rows: CheckpointErrors;
  tooMany: boolean;
  valid: boolean;
} {
  const result: CheckpointErrors = {};
  for (const row of rows) {
    const found: { name?: string; lon?: string; lat?: string } = {};
    const name = row.name.trim();
    if (name.length < 1 || name.length > 80) found.name = 'name_length';
    if (parseCoordinate(row.lon, 180) === null) found.lon = 'lon_invalid';
    if (parseCoordinate(row.lat, 90) === null) found.lat = 'lat_invalid';
    if (Object.keys(found).length > 0) result[row.key] = found;
  }
  const tooMany = rows.length > MAX_CHECKPOINTS;
  return { rows: result, tooMany, valid: Object.keys(result).length === 0 && !tooMany };
}

/** `datetime-local` value (local time) to an ISO instant. */
export function toIso(local: string): string {
  return new Date(local).toISOString();
}

/** Where the login page sends the user back to after signing in. */
export function loginUrl(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}

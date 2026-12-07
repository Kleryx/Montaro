import { z } from 'zod';

export const MAX_TRIP_MS = 7 * 24 * 60 * 60 * 1000;

export interface TripFormValues {
  planId: string | null;
  trailId: string | null;
  startAt: string;
  returnAt: string;
  contactName: string;
  contactEmail: string;
  notes: string;
}

const emailCheck = z.string().email();

/** Error keys (namespace `trip-plans`, group `validation`) per field; empty when valid. */
export function validateTrip(
  values: TripFormValues,
): Partial<Record<keyof TripFormValues, string>> {
  const errors: Partial<Record<keyof TripFormValues, string>> = {};
  if (!values.planId && !values.trailId) errors.trailId = 'trail_required';
  const start = new Date(values.startAt).getTime();
  const end = new Date(values.returnAt).getTime();
  if (!values.startAt || Number.isNaN(start)) errors.startAt = 'start_required';
  if (!values.returnAt || Number.isNaN(end)) errors.returnAt = 'return_required';
  else if (!Number.isNaN(start)) {
    if (end <= start) errors.returnAt = 'return_after_start';
    else if (end > start + MAX_TRIP_MS) errors.returnAt = 'return_max_7_days';
  }
  const name = values.contactName.trim();
  if (name.length < 1 || name.length > 80) errors.contactName = 'contact_name_length';
  if (!emailCheck.safeParse(values.contactEmail.trim()).success)
    errors.contactEmail = 'email_invalid';
  if (values.notes.length > 500) errors.notes = 'notes_length';
  return errors;
}

/** `datetime-local` value (local time) to an ISO instant. */
export function toIso(local: string): string {
  return new Date(local).toISOString();
}

/** An ISO instant to the value `datetime-local` expects (local time, minutes). */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function addHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3_600_000).toISOString();
}

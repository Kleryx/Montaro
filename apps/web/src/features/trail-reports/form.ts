import { type Condition, CONDITIONS, MAX_AGE_DAYS, MAX_CONDITIONS, MAX_TEXT } from './api';

/** A date as `YYYY-MM-DD` in the browser's time zone. */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todayIso(now: Date = new Date()): string {
  return isoDate(now);
}

/** The earliest tour date the API accepts: today minus 30 days. */
export function earliestIso(now: Date = new Date()): string {
  const earliest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - MAX_AGE_DAYS);
  return isoDate(earliest);
}

export type FormErrors = Partial<Record<'hiked_on' | 'conditions' | 'text', string>>;

/** Client-side check; the values are suffixes of `trail-reports.form.errors`. */
export function validateReport(
  input: { hiked_on: string; conditions: readonly Condition[]; text: string },
  now: Date = new Date(),
): {
  value: { hiked_on: string; conditions: Condition[]; text: string } | null;
  errors: FormErrors;
} {
  const errors: FormErrors = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.hiked_on)) errors.hiked_on = 'dateRequired';
  else if (input.hiked_on > todayIso(now)) errors.hiked_on = 'dateFuture';
  else if (input.hiked_on < earliestIso(now)) errors.hiked_on = 'dateTooOld';

  if (input.conditions.length === 0) errors.conditions = 'conditionsRequired';
  else if (input.conditions.length > MAX_CONDITIONS) errors.conditions = 'conditionsTooMany';
  else if (input.conditions.some((value) => !CONDITIONS.includes(value))) {
    errors.conditions = 'conditionsRequired';
  }

  const text = input.text.trim();
  if (text.length > MAX_TEXT) errors.text = 'textTooLong';

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return { value: { hiked_on: input.hiked_on, conditions: [...input.conditions], text }, errors };
}

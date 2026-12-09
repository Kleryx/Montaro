import { MAX_REPORT_TEXT, MAX_REVIEW_TEXT, REPORT_WINDOW_DAYS } from './constants';

/** A key of `validation.*` in the `mobile-contribute` namespace. */
export type ValidationKey =
  | 'ratingRequired'
  | 'dateInvalid'
  | 'dateFuture'
  | 'dateTooOld'
  | 'textTooLong'
  | 'conditionsRequired'
  | 'conditionsTooMany'
  | 'photoRequired';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` of a date in the device time zone. */
export function isoDay(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

function isRealDate(value: string): boolean {
  const match = DATE.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function validateDate(
  value: string,
  today: Date,
  maxAgeDays: number | null,
): ValidationKey | null {
  if (!isRealDate(value)) return 'dateInvalid';
  const todayIso = isoDay(today);
  if (value > todayIso) return 'dateFuture';
  if (maxAgeDays !== null) {
    const oldest = new Date(today.getFullYear(), today.getMonth(), today.getDate() - maxAgeDays);
    if (value < isoDay(oldest)) return 'dateTooOld';
  }
  return null;
}

export function validateReview(
  input: { rating: number | null; hikedOn: string; text: string },
  today: Date,
): ValidationKey | null {
  if (input.rating === null || input.rating < 1 || input.rating > 5) return 'ratingRequired';
  const date = validateDate(input.hikedOn, today, null);
  if (date) return date;
  if (input.text.length > MAX_REVIEW_TEXT) return 'textTooLong';
  return null;
}

export function validateReport(
  input: { hikedOn: string; conditions: readonly string[]; text: string },
  today: Date,
): ValidationKey | null {
  const date = validateDate(input.hikedOn, today, REPORT_WINDOW_DAYS);
  if (date) return date;
  if (input.conditions.length < 1) return 'conditionsRequired';
  if (input.conditions.length > 6) return 'conditionsTooMany';
  if (input.text.length > MAX_REPORT_TEXT) return 'textTooLong';
  return null;
}

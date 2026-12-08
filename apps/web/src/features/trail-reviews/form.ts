import { ApiError } from '@/lib/api';

import { MAX_TEXT_LENGTH, type ReviewInput } from './api';

/** Today as `YYYY-MM-DD` in the browser's time zone (the latest allowed hiking date). */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export type FormErrors = Partial<Record<'rating' | 'hiked_on' | 'text', string>>;

/** Client-side check; the keys are suffixes of `trail-reviews.form.errors`. */
export function validateReview(
  input: { rating: number | null; text: string; hiked_on: string },
  today: string = todayIso(),
): { value: ReviewInput | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (input.rating === null) errors.rating = 'ratingRequired';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.hiked_on)) errors.hiked_on = 'dateRequired';
  else if (input.hiked_on > today) errors.hiked_on = 'dateFuture';
  if (input.text.length > MAX_TEXT_LENGTH) errors.text = 'textTooLong';
  if (Object.keys(errors).length > 0 || input.rating === null) return { value: null, errors };
  return { value: { rating: input.rating, text: input.text, hiked_on: input.hiked_on }, errors };
}

/** Key under `trail-reviews.errors` for an API failure; unknown failures become `generic`. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  switch (error.code) {
    case 'unauthorized':
      return 'unauthorized';
    case 'email_not_verified':
      return 'email_not_verified';
    case 'rate_limited':
      return 'rate_limited';
    case 'validation_error':
      return 'validation_error';
    case 'own_review':
      return 'own_review';
    default:
      return error.status === 401 ? 'unauthorized' : 'generic';
  }
}

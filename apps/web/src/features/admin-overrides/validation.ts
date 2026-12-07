import { FIELD_KIND, type OverrideField, type OverrideValue, SAC_SCALES } from './schemas';

export const REASON_MIN = 10;
export const REASON_MAX = 500;

/** Keys under `validation.*` in the `admin-overrides` namespace. */
export type ValidationError =
  | 'name_length'
  | 'text_too_long'
  | 'description_too_long'
  | 'sac_required'
  | 'url_https'
  | 'reason_length'
  | 'source_https';

export function isHttpsUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Checks the edited value the way the API does; returns the value to send or the error. */
export function checkValue(
  field: OverrideField,
  draft: string | boolean,
): { value: OverrideValue } | { error: ValidationError } {
  const kind = FIELD_KIND[field];
  if (kind === 'bool') return { value: draft === true };
  const text = typeof draft === 'string' ? draft.trim() : '';
  switch (kind) {
    case 'sac':
      return (SAC_SCALES as readonly string[]).includes(text)
        ? { value: text }
        : { error: 'sac_required' };
    case 'url':
      return isHttpsUrl(text) ? { value: text } : { error: 'url_https' };
    case 'longText':
      return text.length <= 5000 ? { value: text } : { error: 'description_too_long' };
    case 'text':
      if (field === 'name') {
        return text.length >= 1 && text.length <= 200 ? { value: text } : { error: 'name_length' };
      }
      return text.length <= 200 ? { value: text } : { error: 'text_too_long' };
  }
}

export function checkReason(reason: string): ValidationError | null {
  const length = reason.trim().length;
  return length >= REASON_MIN && length <= REASON_MAX ? null : 'reason_length';
}

export function checkSource(source: string): { value: string | null } | { error: ValidationError } {
  const text = source.trim();
  if (!text) return { value: null };
  return isHttpsUrl(text) ? { value: text } : { error: 'source_https' };
}

import type { VerificationInput, VerificationMethod } from './schemas';

export const NOTE_MAX = 500;

/** Keys under `admin.validation.*` in the `trail-verification` namespace. */
export type ValidationError =
  'source_required' | 'source_https' | 'note_length' | 'date_required' | 'date_future';

export interface Draft {
  method: VerificationMethod;
  sourceUrl: string;
  note: string;
  verifiedAt: string;
}

export function isHttpsUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Today as `YYYY-MM-DD` in the local time zone. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export type Checked =
  | { input: VerificationInput }
  | { errors: Partial<Record<'source' | 'note' | 'date', ValidationError>> };

/** Checks the form the way the API does; returns the body to send or the errors. */
export function checkDraft(draft: Draft, now: Date = new Date()): Checked {
  const errors: Partial<Record<'source' | 'note' | 'date', ValidationError>> = {};
  const source = draft.sourceUrl.trim();
  const note = draft.note.trim();
  if (draft.method === 'official_source' && !source) errors.source = 'source_required';
  else if (source && !isHttpsUrl(source)) errors.source = 'source_https';
  if (note.length > NOTE_MAX) errors.note = 'note_length';
  if (!draft.verifiedAt) errors.date = 'date_required';
  else if (draft.verifiedAt > today(now)) errors.date = 'date_future';
  if (Object.keys(errors).length > 0) return { errors };
  return {
    input: {
      method: draft.method,
      source_url: source || null,
      note: note || null,
      verified_at: draft.verifiedAt,
    },
  };
}

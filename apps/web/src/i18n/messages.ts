import { MESSAGES } from './messages.generated';
import type { Locale } from './routing';

export type Messages = Record<string, unknown>;

/** Every namespace of `locale`, bundled at build time (see scripts/generate-messages.mjs). */
export function loadMessages(locale: Locale): Messages {
  return MESSAGES[locale];
}

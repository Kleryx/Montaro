import { messageFiles } from './messages-source';

export const locales = ['ro', 'en'] as const;
export type Locale = (typeof locales)[number];
export type LanguagePreference = Locale | 'system';
export type Messages = Record<string, Record<string, unknown>>;

export const DEFAULT_LOCALE: Locale = 'en';

function isLocale(value: string | null | undefined): value is Locale {
  return value === 'ro' || value === 'en';
}

/** Romanian when the device is set to Romanian, English otherwise; a manual choice always wins. */
export function resolveLocale(
  preference: LanguagePreference,
  deviceLanguageCodes: readonly (string | null)[],
): Locale {
  if (preference !== 'system') return preference;
  const first = deviceLanguageCodes.find((code) => code !== null && code !== undefined);
  return isLocale(first) ? first : DEFAULT_LOCALE;
}

export interface MessageFiles {
  keys(): string[];
  (id: string): unknown;
}

/** Builds `{ namespace: messages }` for one locale from files named `./<locale>/<namespace>.json`. */
export function loadMessages(locale: Locale, files: MessageFiles = messageFiles): Messages {
  const messages: Messages = {};
  for (const key of files.keys()) {
    const match = /^\.\/([^/]+)\/([^/]+)\.json$/.exec(key);
    if (!match || match[1] !== locale) continue;
    const namespace = match[2];
    if (namespace === undefined) continue;
    const content = files(key) as { default?: unknown };
    const value = (content.default ?? content) as Record<string, unknown>;
    messages[namespace] = value;
  }
  return messages;
}

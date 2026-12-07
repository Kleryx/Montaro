/**
 * Version of the Terms shown at registration. It must equal `version` in the header of
 * `docs/legal/terms.*.md`; a test enforces this, so bump both together.
 */
export const TERMS_VERSION = '1';

export const LEGAL_DOCS = ['terms', 'privacy', 'cookies'] as const;
export type LegalDocSlug = (typeof LEGAL_DOCS)[number];

export function isLegalDoc(value: string): value is LegalDocSlug {
  return (LEGAL_DOCS as readonly string[]).includes(value);
}

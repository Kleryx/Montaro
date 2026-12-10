import type { Credit } from './api';

/** What the "i" of a photo shows. `null` means there is nothing to credit, so no "i" at all. */
export type CreditInfo =
  | { kind: 'imported'; credit: Credit; author: string | null }
  | { kind: 'user'; name: string };

/** CC0 and public domain photos need no credit: they have no "i" (#749). */
export function isPublicDomain(credit: Credit): boolean {
  const license = credit.license.toLowerCase();
  const url = (credit.license_url ?? '').toLowerCase();
  return (
    license.startsWith('cc0') ||
    license.includes('public domain') ||
    license.startsWith('pdm') ||
    url.includes('creativecommons.org/publicdomain/')
  );
}

export function creditInfo(
  credit: Credit | null | undefined,
  uploaderName: string | null | undefined,
): CreditInfo | null {
  if (credit) {
    return isPublicDomain(credit) ? null : { kind: 'imported', credit, author: credit.author };
  }
  const name = uploaderName?.trim();
  return name ? { kind: 'user', name } : null;
}

/** Only web links from the source are made clickable. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

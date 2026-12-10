import { getPathname } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';

/** Absolute, shareable URL of a collection page, in the given locale. */
export function collectionUrl(id: string, locale: Locale): string {
  const path = getPathname({ href: `/collections/${encodeURIComponent(id)}`, locale });
  return `${window.location.origin}${path}`;
}

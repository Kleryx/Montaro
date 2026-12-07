import { markingLabel, type MarkingLocale } from '@montaro/geo';

import type { SearchItem } from './api';

/** Where a result leads: a trail page, a place page or the explore map filtered by area. */
export function hitHref(item: SearchItem): string {
  if (item.type === 'trail') return `/trails/${encodeURIComponent(item.slug ?? item.id)}`;
  if (item.type === 'poi') return `/places/${encodeURIComponent(item.id)}`;
  return `/?area_id=${encodeURIComponent(item.id)}`;
}

/** "9,8 km" / "850 m", using the active locale's number format. */
export function formatLength(
  meters: number,
  formatNumber: (value: number, options: Intl.NumberFormatOptions) => string,
): string {
  if (Math.round(meters) < 1000) return `${formatNumber(Math.round(meters), {})} m`;
  const km = meters / 1000;
  const digits = km < 100 ? 1 : 0;
  return `${formatNumber(km, { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`;
}

/** The marking as text ("bandă roșie"), for a trail result. */
export function trailMarkingText(item: SearchItem, locale: MarkingLocale): string {
  return markingLabel(item.marking ?? null, locale);
}

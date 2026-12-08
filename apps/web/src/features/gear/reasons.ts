import type { RecommendedItem } from './schemas';

/** A translator over the `gear` namespace (next-intl's `useTranslations('gear')`). */
export interface GearTranslator {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
}

/** Parameters a reason message needs; without them the message cannot be written. */
const REQUIRED_PARAMS: Record<string, string[]> = {
  duration_hours: ['hours'],
  ends_after_sunset: ['end', 'sunset'],
};

export function itemName(t: GearTranslator, key: string): string {
  return t.has(`items.${key}`) ? t(`items.${key}`) : t('itemFallback', { key });
}

/** One reason as text. A code or parameters we cannot write is shown as such, never invented. */
export function reasonText(t: GearTranslator, reason: RecommendedItem['reasons'][number]): string {
  const fallback = () => t('reasonFallback', { code: reason.code });
  if (!t.has(`reasons.${reason.code}`)) return fallback();
  const values: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(reason.params)) {
    if (typeof value === 'string' || typeof value === 'number') values[name] = value;
  }
  const required = REQUIRED_PARAMS[reason.code] ?? [];
  if (required.some((name) => !(name in values))) return fallback();
  return t(`reasons.${reason.code}`, values);
}

/** Weight in grams as "850 g" or "1,2 kg"; `null` is "unknown". */
export function formatWeight(
  t: GearTranslator,
  grams: number | null | undefined,
  formatNumber: (value: number, digits: number) => string,
): string {
  if (grams === null || grams === undefined) return t('unknown');
  if (grams < 1000) return t('lists.weightGrams', { value: formatNumber(grams, 0) });
  return t('lists.weightValue', { value: formatNumber(grams / 1000, 1) });
}

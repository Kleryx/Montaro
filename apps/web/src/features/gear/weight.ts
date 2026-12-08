import { useFormatter, useTranslations } from 'next-intl';

import { formatWeight } from './reasons';

/** Formats grams as "850 g" / "1,2 kg" in the active locale; `null` is "unknown". */
export function useWeight(): (grams: number | null | undefined) => string {
  const t = useTranslations('gear');
  const format = useFormatter();
  return (grams) =>
    formatWeight(t, grams, (value, digits) =>
      format.number(value, { minimumFractionDigits: 0, maximumFractionDigits: digits }),
    );
}

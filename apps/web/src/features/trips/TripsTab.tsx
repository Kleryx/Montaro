'use client';

import { useTranslations } from 'next-intl';

/** Slot: implemented by its own issue; shows a placeholder until then. */
export function TripsTab() {
  const t = useTranslations('saved');
  return <p data-slot="trips-tab">{t('slot.soon')}</p>;
}

'use client';

import { useTranslations } from 'next-intl';

/** Slot: implemented by its own issue; shows a placeholder until then. */
export function CollectionsTab() {
  const t = useTranslations('saved');
  return <p data-slot="collections-tab">{t('slot.soon')}</p>;
}

'use client';

import { Badge } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/** The "Supporter" badge. Meant for the account page; shown only to supporters. */
export function SupporterBadge() {
  const t = useTranslations('billing');
  return <Badge tone="accent">{t('badge')}</Badge>;
}

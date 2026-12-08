'use client';

import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/** Group tours never track members; the notice says so and points to the safety tools. */
export function NoTrackingNotice() {
  const t = useTranslations('groups');
  return <Callout variant="info" title={t('notice')} />;
}

'use client';

import { EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/** A page whose content is built in another issue. `titleKey` is under `account.nav`. */
export function AccountComingSoon({ titleKey }: { titleKey: string }) {
  const t = useTranslations('account');
  return (
    <EmptyState
      title={t(`nav.${titleKey}`)}
      description={t('states.comingSoon')}
      headingLevel={1}
    />
  );
}

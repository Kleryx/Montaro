'use client';

import { EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';

export function ComingSoon({ titleKey }: { titleKey: string }) {
  const t = useTranslations('common');
  return <EmptyState title={t(titleKey)} description={t('states.comingSoon')} headingLevel={1} />;
}

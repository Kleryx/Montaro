'use client';

import { useTranslations } from 'next-intl';

export function ComingSoon({ titleKey }: { titleKey: string }) {
  const t = useTranslations('common');
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">{t(titleKey)}</h1>
      <p className="opacity-80">{t('states.comingSoon')}</p>
    </section>
  );
}

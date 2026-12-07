'use client';

import { useTranslations } from 'next-intl';

import { DeleteSection } from './DeleteSection';
import { ExportSection } from './ExportSection';

/** `/account/data`: export the user's data and delete the account. */
export function AccountData() {
  const t = useTranslations('account-data');
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>
      <ExportSection />
      <DeleteSection />
    </div>
  );
}

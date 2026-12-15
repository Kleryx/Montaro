'use client';

import { useTranslations } from 'next-intl';

import { ChecklistSection } from './ChecklistSection';
import { InventorySection } from './InventorySection';
import { ListsSection } from './ListsSection';
import { VideoTutorialsSection } from './VideoTutorialsSection';

export function GearPage() {
  const t = useTranslations('gear');
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-10">
      <h1 className="text-3xl font-bold print:hidden">{t('page.title')}</h1>
      <ChecklistSection />
      <ListsSection />
      <InventorySection />
      <VideoTutorialsSection />
    </div>
  );
}

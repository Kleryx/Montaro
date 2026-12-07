'use client';

import { Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { AdminSection } from '../admin-shell/AdminSection';

import { ReviewList } from './ReviewList';
import { TrailOverrides } from './TrailOverrides';

/** `/admin/trails/overrides`: local corrections of trails (editors and admins). */
export function OverridesPage() {
  const t = useTranslations('admin-overrides');
  return (
    <AdminSection path="trails/overrides">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <Tabs
        className="mt-4"
        label={t('tabs.label')}
        items={[
          { value: 'edit', label: t('tabs.edit'), content: <TrailOverrides /> },
          { value: 'review', label: t('tabs.review'), content: <ReviewList /> },
        ]}
      />
    </AdminSection>
  );
}

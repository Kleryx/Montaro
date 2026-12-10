'use client';

import { Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { ReviewList } from './ReviewList';
import { TrailOverrides } from './TrailOverrides';

/** `/admin/trails/overrides`: local corrections of trails (editors and admins). */
export function OverridesPage() {
  const t = useTranslations('admin-overrides');
  return (
    <AdminSection path="trails/overrides">
      <AdminPageHeader title={t('title')} description={t('intro')} />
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

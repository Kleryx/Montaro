'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { TrailSearch } from './TrailSearch';
import { VerificationForm } from './VerificationForm';
import { VerifiedList } from './VerifiedList';

/** `/admin/trails/verification`: set or delete trail verifications (editors and admins). */
export function AdminVerificationPage() {
  const t = useTranslations('trail-verification');
  const [picked, setPicked] = useState<{ slug: string; name: string } | null>(null);
  return (
    <AdminSection path="trails/verification">
      <AdminPageHeader title={t('admin.title')} description={t('admin.intro')} />
      <div className="mt-4 space-y-6">
        <TrailSearch onPick={setPicked} />
        {picked ? (
          <VerificationForm key={picked.slug} slug={picked.slug} name={picked.name} />
        ) : (
          <p className="text-text-muted">{t('admin.search.pickFirst')}</p>
        )}
        <VerifiedList onEdit={setPicked} />
      </div>
    </AdminSection>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';

import { TrailSearch } from './TrailSearch';
import { VerificationForm } from './VerificationForm';
import { VerifiedList } from './VerifiedList';

/** `/admin/trails/verification`: set or delete trail verifications (editors and admins). */
export function AdminVerificationPage() {
  const t = useTranslations('trail-verification');
  const [picked, setPicked] = useState<{ slug: string; name: string } | null>(null);
  return (
    <AdminSection path="trails/verification">
      <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
      <p className="mt-2 text-text-muted">{t('admin.intro')}</p>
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

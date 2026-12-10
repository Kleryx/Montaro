'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { BulletinForm } from './BulletinForm';
import { BulletinList } from './BulletinList';
import type { Bulletin } from './schemas';

type View = { kind: 'list' } | { kind: 'form'; bulletin: Bulletin | null };

/** `/admin/avalanche`: editors and admins enter the official avalanche bulletin. */
export function AdminAvalanchePage() {
  const t = useTranslations('avalanche');
  const [view, setView] = useState<View>({ kind: 'list' });
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <AdminSection path="avalanche">
      <AdminPageHeader title={t('admin.title')} description={t('admin.intro')} />
      <div aria-live="polite">{notice ? <Callout variant="success" title={notice} className="mt-3" /> : null}</div>
      <div className="mt-4">
        {view.kind === 'list' ? (
          <BulletinList
            onNew={() => {
              setNotice(null);
              setView({ kind: 'form', bulletin: null });
            }}
            onEdit={(bulletin) => {
              setNotice(null);
              setView({ kind: 'form', bulletin });
            }}
          />
        ) : (
          <div className="space-y-3">
            <Button type="button" variant="ghost" onClick={() => setView({ kind: 'list' })}>
              {t('admin.form.back')}
            </Button>
            <h2 className="text-xl font-semibold">
              {view.bulletin ? t('admin.form.editTitle') : t('admin.form.newTitle')}
            </h2>
            <BulletinForm
              key={view.bulletin?.id ?? 'new'}
              bulletin={view.bulletin}
              onSaved={() => {
                setNotice(t('admin.form.saved'));
                setView({ kind: 'list' });
              }}
              onCancel={() => setView({ kind: 'list' })}
            />
          </div>
        )}
      </div>
    </AdminSection>
  );
}

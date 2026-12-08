'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { useAdminAccess } from '../admin-shell/AdminAccess';
import { useAdminMe } from '../admin-shell/session';

import { AlertForm } from './AlertForm';
import { AlertList } from './AlertList';
import type { Alert } from './schemas';

type View = { kind: 'list' } | { kind: 'form'; alert: Alert | null };

/** `/admin/alerts`: editors, admins and park admins (in their area) manage official alerts. */
export function AlertsPage() {
  const t = useTranslations('admin-alerts');
  const { roles } = useAdminAccess();
  const me = useAdminMe();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [notice, setNotice] = useState<string | null>(null);

  // Editors and admins are not limited; a park admin only has the areas of the role's scope.
  const unrestricted = roles.includes('editor') || roles.includes('admin');
  const scopeAreaIds = unrestricted
    ? null
    : (me.data?.roles ?? [])
        .filter((role) => role.role === 'park_admin' && role.scope?.type === 'area')
        .map((role) => role.scope?.id ?? '')
        .filter(Boolean);

  return (
    <AdminSection path="alerts">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <div aria-live="polite">{notice ? <p className="mt-3 font-semibold">{notice}</p> : null}</div>
      <div className="mt-4">
        {view.kind === 'list' ? (
          <AlertList
            onNew={() => {
              setNotice(null);
              setView({ kind: 'form', alert: null });
            }}
            onEdit={(alert) => {
              setNotice(null);
              setView({ kind: 'form', alert });
            }}
            onExpired={() => setNotice(t('expire.done'))}
          />
        ) : (
          <div className="space-y-3">
            <Button type="button" variant="ghost" onClick={() => setView({ kind: 'list' })}>
              {t('form.back')}
            </Button>
            <h2 className="text-xl font-semibold">
              {view.alert ? t('form.editTitle') : t('form.newTitle')}
            </h2>
            <AlertForm
              key={view.alert?.id ?? 'new'}
              alert={view.alert}
              scopeAreaIds={scopeAreaIds}
              onSaved={() => {
                setNotice(t('form.saved'));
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

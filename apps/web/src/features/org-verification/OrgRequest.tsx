'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { fetchMyRequests, myOrgRequestsKey } from './client';
import { RequestForm } from './RequestForm';
import type { OrgRequest as OrgRequestItem, OrgStatus } from './schemas';

const TONES: Record<OrgStatus, 'warning' | 'brand' | 'critical'> = {
  pending: 'warning',
  approved: 'brand',
  rejected: 'critical',
};

function RequestRow({ item }: { item: OrgRequestItem }) {
  const t = useTranslations('org-verification');
  const format = useFormatter();
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  return (
    <li className="flex flex-col gap-1 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{item.org_name}</span>
        <Badge tone={TONES[item.status]}>{t(`statuses.${item.status}`)}</Badge>
      </div>
      <p className="text-sm">{t(`orgTypes.${item.org_type}`)}</p>
      {item.scope ? (
        <p className="text-sm">
          {t('account.scope', {
            type: t(`scopeTypes.${item.scope.type}`),
            name: item.scope.name ?? t('unknown'),
          })}
        </p>
      ) : null}
      <p className="text-sm text-text-muted">
        {t('account.sentOn', { date: when(item.created_at) })}
      </p>
      {item.decided_at ? (
        <p className="text-sm text-text-muted">
          {t('account.decidedOn', { date: when(item.decided_at) })}
        </p>
      ) : null}
      {item.note ? <p className="text-sm">{t('account.note', { note: item.note })}</p> : null}
    </li>
  );
}

/** `/account/organization`: ask for an organization's verification and follow the request. */
export function OrgRequest() {
  const t = useTranslations('org-verification');
  const format = useFormatter();
  const [sent, setSent] = useState(false);
  const requests = useQuery({
    queryKey: myOrgRequestsKey,
    queryFn: ({ signal }) => fetchMyRequests(signal),
  });
  const items = requests.data?.items ?? [];
  const pending = items.find((item) => item.status === 'pending');

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t('account.title')}</h1>
        <p>{t('account.intro')}</p>
        <p>{t('manualNotice')}</p>
      </header>
      <div aria-live="polite" className="flex flex-col gap-4">
        {sent ? <Callout title={t('account.form.sent')} /> : null}
        {requests.isPending ? <Skeleton className="h-32" label={t('account.loading')} /> : null}
        {requests.isError ? (
          <Callout variant="critical" title={t('account.loadError')}>
            <Button variant="secondary" onClick={() => void requests.refetch()}>
              {t('account.retry')}
            </Button>
          </Callout>
        ) : null}
        {pending ? (
          <Callout variant="info" title={t('account.pendingTitle')}>
            {t('account.pendingBody', {
              name: pending.org_name,
              date: format.dateTime(new Date(pending.created_at), { dateStyle: 'long' }),
            })}
          </Callout>
        ) : null}
      </div>
      {requests.isSuccess && !pending ? <RequestForm onSent={() => setSent(true)} /> : null}
      {requests.isSuccess ? (
        <section aria-labelledby="org-history-title" className="flex flex-col gap-3">
          <h2 id="org-history-title" className="text-xl font-semibold">
            {t('account.historyTitle')}
          </h2>
          {items.length === 0 ? (
            <EmptyState illustration="/illustrations/admin.svg" title={t('account.empty')} headingLevel={3} />
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <RequestRow key={item.id} item={item} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

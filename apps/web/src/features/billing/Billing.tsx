'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import { entitlementsKey, fetchEntitlements, openPortal } from './client';
import { billingErrorKey } from './errors';
import { goTo } from './redirect';
import { SupporterBadge } from './SupporterBadge';

/** `/account/billing`: subscription status, validity and the link to the customer portal. */
export function Billing() {
  const t = useTranslations('billing');
  const format = useFormatter();
  const entitlements = useQuery({
    queryKey: entitlementsKey,
    queryFn: ({ signal }) => fetchEntitlements(signal),
  });
  const [failure, setFailure] = useState<unknown>(null);

  const portal = useMutation({
    mutationFn: openPortal,
    onMutate: () => setFailure(null),
    onSuccess: (data) => goTo(data.portal_url),
    onError: (error) => setFailure(error),
  });

  const data = entitlements.data;
  return (
    <section aria-labelledby="billing-title" className="flex flex-col gap-4">
      <h1 id="billing-title" className="text-2xl font-semibold">
        {t('account.title')}
      </h1>
      {entitlements.isPending ? <Skeleton className="h-24" label={t('loading')} /> : null}
      {entitlements.isError ? (
        <Callout variant="critical" title={t('account.loadError')}>
          {t(`errors.${billingErrorKey(entitlements.error)}`)}
        </Callout>
      ) : null}
      {data && data.plan === 'free' ? (
        <>
          <p>{t('account.notPlus')}</p>
          <Button asChild className="self-start">
            <Link href="/supporter">{t('account.becomePlus')}</Link>
          </Button>
        </>
      ) : null}
      {data && data.plan !== 'free' ? (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <SupporterBadge />
            <span>{t('account.active')}</span>
          </p>
          <p>
            {data.valid_until
              ? t('account.validUntil', {
                  date: format.dateTime(new Date(data.valid_until), { dateStyle: 'long' }),
                })
              : t('account.validUnknown')}
          </p>
          {failure !== null ? (
            <Callout variant="critical" title={t(`errors.${billingErrorKey(failure)}`)} />
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={portal.isPending}
            onClick={() => portal.mutate()}
          >
            {portal.isPending ? t('redirecting') : t('account.manage')}
          </Button>
        </>
      ) : null}
    </section>
  );
}

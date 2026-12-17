'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import { fetchPlans, plansKey, startCheckout } from './client';
import { billingErrorKey } from './errors';
import { goTo } from './redirect';
import { PLAN_INTERVALS, type Plan } from './schemas';

export const FUNDING = ['servers', 'data', 'development'] as const;
export const FREE_FEATURES = [
  'maps',
  'offline',
  'safety',
  'alerts',
  'weather',
  'plans',
  'sharing',
  'exports',
] as const;

function PlanCard({
  plan,
  busy,
  onChoose,
}: {
  plan: Plan;
  busy: boolean;
  onChoose: (id: string) => void;
}) {
  const t = useTranslations('billing');
  const format = useFormatter();
  const price = format.number(plan.price_ron, {
    style: 'currency',
    currency: 'RON',
    maximumFractionDigits: 0,
  });
  const label = t(`plans.${plan.interval}`);
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <h3 className="text-lg font-semibold">{label}</h3>
      <p className="text-2xl font-semibold">{t(`plans.price.${plan.interval}`, { price })}</p>
      {plan.benefits.length > 0 ? (
        <ul className="list-disc ps-5">
          {plan.benefits.map((benefit) => (
            <li key={benefit}>
              {t.has(`benefits.${benefit}`) ? t(`benefits.${benefit}`) : benefit}
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        className="self-start"
        disabled={busy}
        aria-label={t('subscribeFor', { plan: label })}
        onClick={() => onChoose(plan.id)}
      >
        {busy ? t('redirecting') : t('subscribe')}
      </Button>
    </li>
  );
}

/** `/supporter`: what the subscription pays for, what stays free, and the two plans. */
export function Supporter() {
  const t = useTranslations('billing');
  const plans = useQuery({ queryKey: plansKey, queryFn: ({ signal }) => fetchPlans(signal) });
  const [failure, setFailure] = useState<unknown>(null);

  const checkout = useMutation({
    mutationFn: startCheckout,
    onMutate: () => setFailure(null),
    onSuccess: (data) => goTo(data.checkout_url),
    onError: (error) => setFailure(error),
  });

  const items = [...(plans.data?.items ?? [])].sort(
    (a, b) => PLAN_INTERVALS.indexOf(a.interval) - PLAN_INTERVALS.indexOf(b.interval),
  );
  const failureKey = failure === null ? null : billingErrorKey(failure);
  const unavailable = plans.isError && billingErrorKey(plans.error) === 'provider_not_configured';

  return (
    <div className="mx-auto flex max-w-page-narrow flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>

      <section aria-labelledby="funds-title" className="flex flex-col gap-3">
        <h2 id="funds-title" className="text-xl font-semibold">
          {t('funds.title')}
        </h2>
        <ul className="list-disc ps-5">
          {FUNDING.map((key) => (
            <li key={key}>{t(`funds.${key}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="free-title" className="flex flex-col gap-3">
        <h2 id="free-title" className="text-xl font-semibold">
          {t('free.title')}
        </h2>
        <p>{t('free.intro')}</p>
        <ul className="list-disc ps-5">
          {FREE_FEATURES.map((key) => (
            <li key={key}>{t(`free.items.${key}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="plans-title" className="flex flex-col gap-3">
        <h2 id="plans-title" className="text-xl font-semibold">
          {t('plans.title')}
        </h2>
        {failureKey !== null ? (
          <Callout variant="critical" title={t(`errors.${failureKey}`)}>
            {failureKey === 'unauthorized' ? (
              <Link
                href="/login?next=%2Fsupporter"
                className="inline-flex min-h-11 items-center underline"
              >
                {t('loginLink')}
              </Link>
            ) : null}
            {failureKey === 'already_subscribed' ? (
              <Link href="/account/billing" className="inline-flex min-h-11 items-center underline">
                {t('manageLink')}
              </Link>
            ) : null}
          </Callout>
        ) : null}
        {plans.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
        {unavailable ? (
          <Callout variant="info" title={t('errors.provider_not_configured')} />
        ) : null}
        {plans.isError && !unavailable ? (
          <Callout variant="critical" title={t('plans.loadError')}>
            {t(`errors.${billingErrorKey(plans.error)}`)}
          </Callout>
        ) : null}
        {plans.isSuccess && items.length === 0 ? <p>{t('plans.empty')}</p> : null}
        {items.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {items.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                busy={checkout.isPending}
                onChoose={(id) => checkout.mutate(id)}
              />
            ))}
          </ul>
        ) : null}
        <p className="text-text-muted">{t('plans.note')}</p>
      </section>
    </div>
  );
}

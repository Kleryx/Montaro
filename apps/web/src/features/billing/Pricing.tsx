'use client';

import { Button, Callout, SegmentedControl, Skeleton } from '@montaro/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useEntitlements } from '@/lib/entitlements';

import { fetchPlans, plansKey, startCheckout } from './client';
import { billingErrorKey } from './errors';
import { goTo } from './redirect';
import { PLAN_INTERVALS, type Plan, type PlanColumn } from './schemas';

type Interval = (typeof PLAN_INTERVALS)[number];

const FREE_ITEMS = ['maps', 'planning', 'safety', 'ai_search'] as const;
const FAQ = ['invoices', 'cancel', 'data', 'trial'] as const;

/** Whole-number discount of the yearly price against twelve monthly payments, or null if unknown. */
export function yearlySavingPercent(monthly: Plan | undefined, yearly: Plan | undefined) {
  if (!monthly || !yearly || monthly.price_ron <= 0) return null;
  const percent = Math.round((1 - yearly.price_ron / (monthly.price_ron * 12)) * 100);
  return percent > 0 ? percent : null;
}

function Limits({ column }: { column: PlanColumn | undefined }) {
  const t = useTranslations('billing.pricing');
  const entries = Object.entries(column?.limits ?? {}).filter(([name]) =>
    t.has(`limits.${name}`),
  );
  if (entries.length === 0) return null;
  return (
    <>
      <h4 className="font-semibold">{t('limits.title')}</h4>
      <ul className="list-disc ps-5">
        {entries.map(([name, value]) => (
          <li key={name}>
            {t(`limits.${name}`)}: {value === null ? t('limitTbd') : value}
          </li>
        ))}
      </ul>
    </>
  );
}

/** `/pricing`: the Free and Plus columns, built from what the API says each plan includes. */
export function Pricing() {
  const t = useTranslations('billing');
  const format = useFormatter();
  const entitlements = useEntitlements();
  const plans = useQuery({ queryKey: plansKey, queryFn: ({ signal }) => fetchPlans(signal) });
  const [interval, setInterval] = useState<Interval>('year');
  const [failure, setFailure] = useState<unknown>(null);

  const checkout = useMutation({
    mutationFn: startCheckout,
    onMutate: () => setFailure(null),
    onSuccess: (data) => goTo(data.checkout_url),
    onError: (error) => setFailure(error),
  });

  const items = plans.data?.items ?? [];
  const monthly = items.find((plan) => plan.interval === 'month');
  const yearly = items.find((plan) => plan.interval === 'year');
  const selected = interval === 'year' ? yearly : monthly;
  const saving = yearlySavingPercent(monthly, yearly);
  const catalog = plans.data?.catalog ?? [];
  const freeColumn = catalog.find((column) => column.id === 'free');
  const paidColumns = catalog.filter((column) => column.id !== 'free');
  const trialDays = plans.data?.trial_days ?? 0;
  const failureKey = failure === null ? null : billingErrorKey(failure);
  const money = (value: number) =>
    format.number(value, { style: 'currency', currency: 'RON', maximumFractionDigits: 0 });

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t('pricing.title')}</h1>
        <p>{t('pricing.intro')}</p>
      </header>

      <Callout variant="info" title={t('pricing.safety.title')}>
        {t('pricing.safety.body')}
      </Callout>

      <div className="flex flex-col items-start gap-2">
        <SegmentedControl
          label={t('pricing.period.label')}
          value={interval}
          onValueChange={(value) => setInterval(value === 'month' ? 'month' : 'year')}
          options={PLAN_INTERVALS.map((value) => ({
            value,
            label: t(`pricing.period.${value}`),
          }))}
        />
        {saving !== null ? (
          <p className="text-text-muted">{t('pricing.save', { percent: saving })}</p>
        ) : null}
      </div>

      {plans.isPending ? <Skeleton className="h-64" label={t('loading')} /> : null}
      {plans.isError ? (
        <Callout variant="critical" title={t('plans.loadError')}>
          {t(`errors.${billingErrorKey(plans.error)}`)}
        </Callout>
      ) : null}
      {plans.isSuccess && items.length === 0 ? <p>{t('plans.empty')}</p> : null}

      {plans.isSuccess && items.length > 0 ? (
        <ul className="grid gap-4 md:grid-cols-2">
          <li className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <h2 className="text-xl font-semibold">{t('pricing.plan.free')}</h2>
            <p className="text-2xl font-semibold">{t('pricing.price.free')}</p>
            <h3 className="font-semibold">{t('pricing.includes')}</h3>
            <ul className="list-disc ps-5">
              {FREE_ITEMS.map((key) => (
                <li key={key}>{t(`pricing.freeItems.${key}`)}</li>
              ))}
            </ul>
            <Limits column={freeColumn} />
          </li>
          {paidColumns.map((column) => (
            <li
              key={column.id}
              className="flex flex-col gap-3 rounded-lg border-2 border-border-strong p-4"
            >
              <h2 className="text-xl font-semibold">
                {t.has(`pricing.plan.${column.id}`)
                  ? t(`pricing.plan.${column.id}`)
                  : t('pricing.plan.other')}
              </h2>
              {selected ? (
                <p className="text-2xl font-semibold">
                  {t(`pricing.price.${selected.interval}`, { price: money(selected.price_ron) })}
                </p>
              ) : null}
              <h3 className="font-semibold">{t('pricing.includes')}</h3>
              <ul className="list-disc ps-5">
                <li>{t('pricing.freeItems.safety')}</li>
                {column.features.map((feature) => (
                  <li key={feature}>
                    {t.has(`pricing.features.${feature}`)
                      ? t(`pricing.features.${feature}`)
                      : feature}
                  </li>
                ))}
              </ul>
              <Limits column={column} />
              {trialDays > 0 ? <p>{t('pricing.trial', { days: trialDays })}</p> : null}
              <p className="text-text-muted">{t('pricing.cancelAnytime')}</p>
              {entitlements.isPlus ? (
                <>
                  <p>{t('pricing.current')}</p>
                  <Button asChild className="self-start">
                    <Link href="/account/billing">{t('pricing.manage')}</Link>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  className="self-start"
                  disabled={checkout.isPending || !selected}
                  onClick={() => selected && checkout.mutate(selected.id)}
                >
                  {checkout.isPending ? t('redirecting') : t('subscribe')}
                </Button>
              )}
              {failureKey !== null ? (
                <Callout variant="critical" title={t(`errors.${failureKey}`)}>
                  {failureKey === 'unauthorized' ? (
                    <Link
                      href="/login?next=%2Fpricing"
                      className="inline-flex min-h-11 items-center underline"
                    >
                      {t('loginLink')}
                    </Link>
                  ) : null}
                  {failureKey === 'already_subscribed' ? (
                    <Link
                      href="/account/billing"
                      className="inline-flex min-h-11 items-center underline"
                    >
                      {t('manageLink')}
                    </Link>
                  ) : null}
                </Callout>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-text-muted">{t('plans.note')}</p>

      <section aria-labelledby="faq-title" className="flex flex-col gap-3">
        <h2 id="faq-title" className="text-xl font-semibold">
          {t('pricing.faq.title')}
        </h2>
        {FAQ.map((key) => (
          <details key={key} className="rounded-lg border border-border p-3">
            <summary className="min-h-11 cursor-pointer font-semibold">
              {t(`pricing.faq.${key}.q`)}
            </summary>
            <p className="mt-2">{t(`pricing.faq.${key}.a`)}</p>
          </details>
        ))}
      </section>
    </div>
  );
}

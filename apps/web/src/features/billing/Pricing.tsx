'use client';

import { Button, Callout, Input, SegmentedControl, Skeleton } from '@montaro/ui';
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
/** Hover/press feedback: lift and shadow only with motion allowed; colour change always. */
const CARD_MOTION =
  'transition-[transform,box-shadow,border-color,filter] duration-200 ease-out motion-safe:hover:-translate-y-1 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.99]';
const BUTTON_MOTION =
  'transition-[transform,box-shadow,background-color,filter] duration-150 ease-out hover:shadow-card active:brightness-90 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand';

const FAQ = ['invoices', 'cancel', 'data', 'trial'] as const;

/** Lowercases and drops diacritics so "intrebari" finds "întrebări". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Whole-number discount of the yearly price against twelve monthly payments, or null if unknown. */
export function yearlySavingPercent(monthly: Plan | undefined, yearly: Plan | undefined) {
  if (!monthly || !yearly || monthly.price_ron <= 0) return null;
  const percent = Math.round((1 - yearly.price_ron / (monthly.price_ron * 12)) * 100);
  return percent > 0 ? percent : null;
}

/** A round check mark; `inverse` is for the dark Plus card. The meaning is also given in text. */
function CheckIcon({ inverse = false }: { inverse?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${
        inverse ? 'bg-on-brand text-brand' : 'bg-brand text-on-brand'
      }`}
    >
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function limitNames(catalog: PlanColumn[], has: (key: string) => boolean) {
  const names = new Set<string>();
  for (const column of catalog) {
    for (const name of Object.keys(column.limits)) if (has(`limits.${name}`)) names.add(name);
  }
  return [...names];
}

/** The comparison table: one row per function, a check where the plan includes it. */
function Comparison({ catalog }: { catalog: PlanColumn[] }) {
  const t = useTranslations('billing.pricing');
  const format = useFormatter();
  const columns = catalog.filter((column) => column.id !== 'free');
  const free = catalog.find((column) => column.id === 'free');
  const plusFeatures = [...new Set(columns.flatMap((column) => column.features))];
  const limits = limitNames(catalog, t.has);
  const planName = (id: string) => (t.has(`plan.${id}`) ? t(`plan.${id}`) : t('plan.other'));
  const mark = (included: boolean) =>
    included ? (
      <>
        <CheckIcon />
        <span className="sr-only">{t('comparison.included')}</span>
      </>
    ) : (
      <>
        <span aria-hidden="true">&mdash;</span>
        <span className="sr-only">{t('comparison.notIncluded')}</span>
      </>
    );
  const cell = 'px-3 py-3 text-center align-middle';
  const limitValue = (column: PlanColumn | undefined, name: string) => {
    const value = column?.limits[name];
    if (value === undefined) return t('limitUnknown');
    return value === null ? t('limitTbd') : format.number(value);
  };

  return (
    <section aria-labelledby="compare-title" className="flex flex-col gap-3">
      <h2 id="compare-title" className="text-xl font-semibold">
        {t('comparison.title')}
      </h2>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[28rem] border-collapse text-start">
          <caption className="sr-only">{t('comparison.caption')}</caption>
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className="px-3 py-3 text-start">
                {t('comparison.feature')}
              </th>
              <th scope="col" className={cell}>
                {t('plan.free')}
              </th>
              {columns.map((column) => (
                <th key={column.id} scope="col" className={`${cell} text-brand`}>
                  {planName(column.id)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FREE_ITEMS.map((key) => (
              <tr key={key} className="border-t border-border">
                <th scope="row" className="px-3 py-3 text-start font-normal">
                  {t(`freeItems.${key}`)}
                </th>
                <td className={cell}>{mark(true)}</td>
                {columns.map((column) => (
                  <td key={column.id} className={cell}>
                    {mark(true)}
                  </td>
                ))}
              </tr>
            ))}
            {plusFeatures.map((feature) => (
              <tr key={feature} className="border-t border-border">
                <th scope="row" className="px-3 py-3 text-start font-normal">
                  {t.has(`features.${feature}`) ? t(`features.${feature}`) : feature}
                </th>
                <td className={cell}>{mark(free?.features.includes(feature) ?? false)}</td>
                {columns.map((column) => (
                  <td key={column.id} className={cell}>
                    {mark(column.features.includes(feature))}
                  </td>
                ))}
              </tr>
            ))}
            {limits.map((name) => (
              <tr key={name} className="border-t border-border">
                <th scope="row" className="px-3 py-3 text-start font-normal">
                  {t(`limits.${name}`)}
                </th>
                <td className={cell}>{limitValue(free, name)}</td>
                {columns.map((column) => (
                  <td key={column.id} className={cell}>
                    {limitValue(column, name)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The FAQ: every question with its answer visible, filtered by a search field. */
function Faq() {
  const t = useTranslations('billing.pricing.faq');
  const [query, setQuery] = useState('');
  const needle = normalize(query.trim());
  const shown = FAQ.filter(
    (key) => needle === '' || normalize(`${t(`${key}.q`)} ${t(`${key}.a`)}`).includes(needle),
  );

  return (
    <section aria-labelledby="faq-title" className="flex flex-col gap-4">
      <h2 id="faq-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <Input
        type="search"
        label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <p role="status" className={shown.length === 0 ? 'text-text-muted' : 'sr-only'}>
        {shown.length === 0 ? t('search.empty', { query: query.trim() }) : ''}
      </p>
      {shown.length > 0 ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {shown.map((key) => (
            <li
              key={key}
              className={`flex flex-col gap-2 rounded-lg border border-border p-4 hover:border-brand hover:bg-surface-muted ${CARD_MOTION}`}
            >
              <h3 className="font-semibold">{t(`${key}.q`)}</h3>
              <p>{t(`${key}.a`)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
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
    <div className="mx-auto flex max-w-page-wide flex-col gap-10">
      <header className="flex flex-col gap-3 text-center md:items-center">
        <h1 className="text-3xl font-semibold md:text-4xl">{t('pricing.title')}</h1>
        <p className="max-w-2xl text-lg text-text-muted">{t('pricing.intro')}</p>
        <div className="flex flex-col items-center gap-2">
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
            <p className="font-semibold text-brand">{t('pricing.save', { percent: saving })}</p>
          ) : null}
        </div>
      </header>

      {plans.isPending ? <Skeleton className="h-64" label={t('loading')} /> : null}
      {plans.isError ? (
        <Callout variant="critical" title={t('plans.loadError')}>
          {t(`errors.${billingErrorKey(plans.error)}`)}
        </Callout>
      ) : null}
      {plans.isSuccess && items.length === 0 ? <p>{t('plans.empty')}</p> : null}

      {plans.isSuccess && items.length > 0 ? (
        <ul className="grid items-stretch gap-6 md:grid-cols-2 md:items-stretch">
          <li
            className={`flex flex-col gap-4 rounded-xl border border-border bg-surface p-6 hover:border-brand hover:shadow-card ${CARD_MOTION}`}
          >
            <h2 className="text-xl font-semibold">{t('pricing.plan.free')}</h2>
            <p className="text-3xl font-semibold">{t('pricing.price.free')}</p>
            <h3 className="font-semibold text-text-muted">{t('pricing.includes')}</h3>
            <ul className="flex flex-col gap-3">
              {FREE_ITEMS.map((key) => (
                <li key={key} className="flex items-start gap-3">
                  <CheckIcon />
                  <span>{t(`pricing.freeItems.${key}`)}</span>
                </li>
              ))}
            </ul>
          </li>
          {paidColumns.map((column) => (
            <li
              key={column.id}
              className={`mt-plus flex flex-col gap-4 rounded-xl border-2 border-brand bg-brand p-6 text-on-brand shadow-card hover:brightness-110 hover:shadow-xl md:p-8 ${CARD_MOTION}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl font-semibold">
                  {t.has(`pricing.plan.${column.id}`)
                    ? t(`pricing.plan.${column.id}`)
                    : t('pricing.plan.other')}
                </h2>
                <span className="mt-plus-badge rounded-full bg-on-brand px-3 py-1 text-sm font-semibold text-brand">
                  {t('pricing.recommended')}
                </span>
              </div>
              {selected ? (
                <p className="text-4xl font-semibold">
                  {t(`pricing.price.${selected.interval}`, { price: money(selected.price_ron) })}
                </p>
              ) : null}
              {trialDays > 0 ? (
                <p className="font-semibold">{t('pricing.trial', { days: trialDays })}</p>
              ) : null}
              <h3 className="font-semibold">{t('pricing.plusIncludes')}</h3>
              <ul className="flex flex-col gap-3">
                <li className="flex items-start gap-3">
                  <CheckIcon inverse />
                  <span>{t('pricing.freeItems.safety')}</span>
                </li>
                {column.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3">
                    <CheckIcon inverse />
                    <span>
                      {t.has(`pricing.features.${feature}`)
                        ? t(`pricing.features.${feature}`)
                        : feature}
                    </span>
                  </li>
                ))}
              </ul>
              {entitlements.isPlus ? (
                <>
                  <p className="font-semibold">{t('pricing.current')}</p>
                  <Button
                    asChild
                    size="lg"
                    className={`mt-plus-cta w-full bg-on-brand text-brand hover:bg-surface md:w-auto md:self-start ${BUTTON_MOTION}`}
                  >
                    <Link href="/account/billing">{t('pricing.manage')}</Link>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  className={`mt-plus-cta w-full bg-on-brand text-brand hover:bg-surface md:w-auto md:self-start ${BUTTON_MOTION}`}
                  disabled={checkout.isPending || !selected}
                  onClick={() => selected && checkout.mutate(selected.id)}
                >
                  {checkout.isPending ? t('redirecting') : t('subscribe')}
                </Button>
              )}
              <p className="opacity-90">{t('pricing.cancelAnytime')}</p>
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

      <Callout variant="info" title={t('pricing.safety.title')}>
        {t('pricing.safety.body')}
      </Callout>

      {plans.isSuccess && items.length > 0 ? <Comparison catalog={catalog} /> : null}
      <p className="text-text-muted">{t('plans.note')}</p>

      <Faq />
    </div>
  );
}

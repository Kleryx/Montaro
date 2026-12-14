'use client';

import { Button, Callout, EmptyState, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { cancel, checkIn, extend, listTripPlans, tripPlansKey } from './client';
import { addHours, toIso, toLocalInput } from './form';
import { CalendarButton } from './CalendarButton';
import { CallSheet } from './CallSheet';
import type { TripPlan } from './schemas';

const ACTIVE = new Set(['active', 'overdue_notified']);

export function TripList() {
  const t = useTranslations('trip-plans');
  const query = useQuery({
    queryKey: tripPlansKey,
    queryFn: ({ signal }) => listTripPlans(signal),
    retry: false,
  });

  if (query.isPending) return <p role="status">{t('list.loading')}</p>;
  if (query.error instanceof ApiError && query.error.status === 401) {
    return (
      <p>
        <Link href="/login?next=/safety/trip-plans" className="underline">
          {t('list.loginRequired')}
        </Link>
      </p>
    );
  }
  if (query.isError) return <Callout variant="critical" title={t('errors.listFailed')} />;
  if (query.data.items.length === 0) return <EmptyState title={t('list.empty')} illustration="/illustrations/plans.svg" />;
  return (
    <ul className="flex flex-col gap-4">
      {query.data.items.map((plan) => (
        <li key={plan.id}>
          <TripCard plan={plan} />
        </li>
      ))}
    </ul>
  );
}

function TripCard({ plan }: { plan: TripPlan }) {
  const t = useTranslations('trip-plans');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [customReturn, setCustomReturn] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: tripPlansKey });
  const failed = (error: unknown) => (error ? t('errors.actionFailed') : null);

  const done = useMutation({ mutationFn: () => checkIn(plan.id), onSuccess: refresh });
  const stop = useMutation({ mutationFn: () => cancel(plan.id), onSuccess: refresh });
  const more = useMutation({
    mutationFn: (iso: string) => extend(plan.id, iso),
    onSuccess: async () => {
      setShowCustom(false);
      await refresh();
    },
  });

  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const isActive = ACTIVE.has(plan.status);
  const canCancel = isActive || plan.status === 'pending_contact_confirmation';
  const pending = done.isPending || stop.isPending || more.isPending;
  const error = failed(done.error ?? stop.error ?? more.error);
  const headingId = `trip-${plan.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-md border border-border p-4"
    >
      <h3 id={headingId} className="text-lg font-semibold">
        {plan.title ?? t('list.untitled')}
      </h3>
      <p className="font-medium">
        {t('list.statusLabel')}: {t(`status.${plan.status}`)}
      </p>
      <p className="text-sm">{t(`statusHint.${plan.status}`)}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="font-medium">{t('list.start')}</dt>
        <dd>{when(plan.start_at)}</dd>
        <dt className="font-medium">{t('list.return')}</dt>
        <dd>{when(plan.expected_return_at)}</dd>
        <dt className="font-medium">{t('list.contact')}</dt>
        <dd>
          {plan.contact.name} ({plan.contact.email})
        </dd>
      </dl>
      <CallSheet plan={plan} />
      {error ? (
        <p role="alert" className="font-medium text-critical-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {isActive ? (
          <>
            <Button disabled={pending} onClick={() => done.mutate()}>
              {t('actions.checkIn')}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => more.mutate(addHours(plan.expected_return_at, 1))}
            >
              {t('actions.extend1')}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => more.mutate(addHours(plan.expected_return_at, 2))}
            >
              {t('actions.extend2')}
            </Button>
            {plan.status === 'active' ? <CalendarButton planId={plan.id} /> : null}
            <Button
              variant="secondary"
              aria-expanded={showCustom}
              onClick={() => {
                setShowCustom((open) => !open);
                setCustomReturn(toLocalInput(plan.expected_return_at));
              }}
            >
              {t('actions.extendCustom')}
            </Button>
          </>
        ) : null}
        {canCancel ? (
          <Button variant="ghost" disabled={pending} onClick={() => stop.mutate()}>
            {t('actions.cancel')}
          </Button>
        ) : null}
      </div>
      {showCustom ? (
        <div className="flex flex-col gap-2">
          <Input
            label={t('actions.customLabel')}
            type="datetime-local"
            value={customReturn}
            onChange={(e) => setCustomReturn(e.target.value)}
          />
          <Button
            disabled={pending || !customReturn}
            onClick={() => more.mutate(toIso(customReturn))}
          >
            {t('actions.extendConfirm')}
          </Button>
        </div>
      ) : null}
    </article>
  );
}

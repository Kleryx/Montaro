'use client';

import { Button, EmptyState } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import {
  confirmHazard,
  fetchHazards,
  type Hazard,
  HazardForm,
  HazardIcon,
  hazardsKey,
} from '@/features/hazards';
import { CONFIRM_ERROR_KEYS, errorKey } from '@/features/hazards/errors';
import type { TrailDetail } from '@/features/trail-page/api';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Slot of the trail page: community hazard reports near the trail, always shown as unverified. */
export function HazardsSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('hazards');
  const [reporting, setReporting] = useState(false);
  const scope = { trailSlug: trail.slug };
  const query = useQuery({
    queryKey: hazardsKey(scope),
    queryFn: ({ signal }) => fetchHazards(scope, signal),
  });
  const items = (query.data?.items ?? []).filter((hazard) => hazard.status === 'visible');

  return (
    <section aria-labelledby="trail-hazards-title" className="flex flex-col gap-3">
      <h2 id="trail-hazards-title" className="text-xl font-semibold">
        {t('section.title')}
      </h2>
      <p className="text-sm font-medium">{t('unverified')}</p>
      <p className="text-sm text-text-muted">{t('unverifiedNote')}</p>

      {query.isError ? (
        <div className="flex flex-col gap-2">
          <p role="alert">{t('section.loadError')}</p>
          <Button variant="secondary" className="self-start" onClick={() => void query.refetch()}>
            {t('section.retry')}
          </Button>
        </div>
      ) : query.isPending ? null : items.length === 0 ? (
        <EmptyState title={t('section.empty')} headingLevel={3} illustration="/illustrations/reports.svg" />
      ) : (
        <ul aria-label={t('section.listLabel')} className="flex flex-col gap-3">
          {items.map((hazard) => (
            <HazardItem key={hazard.id} hazard={hazard} scopeKey={hazardsKey(scope)} />
          ))}
        </ul>
      )}

      {reporting ? (
        <HazardForm onSubmitted={() => setReporting(false)} onCancel={() => setReporting(false)} />
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setReporting(true)}>
          {t('section.report')}
        </Button>
      )}
    </section>
  );
}

function HazardItem({ hazard, scopeKey }: { hazard: Hazard; scopeKey: readonly unknown[] }) {
  const t = useTranslations('hazards');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [confirmed, setConfirmed] = useState(false);

  const observed = Date.parse(hazard.observed_at);
  const known = Number.isFinite(observed);
  const days = known ? Math.max(0, Math.floor((Date.now() - observed) / DAY_MS)) : 0;

  const mutation = useMutation({
    mutationFn: () => confirmHazard(hazard.id),
    onSuccess: (updated) => {
      setConfirmed(true);
      queryClient.setQueryData(
        scopeKey,
        (old: { items: Hazard[] } | undefined) =>
          old && {
            ...old,
            items: old.items.map((item) => (item.id === updated.id ? updated : item)),
          },
      );
    },
    onError: (error) => {
      if (errorKey(error, CONFIRM_ERROR_KEYS) === 'already_confirmed') setConfirmed(true);
    },
  });

  const error = mutation.isError
    ? t(`confirmErrors.${errorKey(mutation.error, CONFIRM_ERROR_KEYS)}`)
    : null;
  const type = t(`types.${hazard.type}`);

  return (
    <li className="list-none">
      <article
        aria-label={type}
        className="flex flex-col gap-2 rounded-lg border-2 border-dashed border-border-strong bg-surface p-3 text-text"
      >
        <header className="flex flex-wrap items-center gap-2">
          <HazardIcon type={hazard.type} />
          <h3 className="text-base font-semibold">{type}</h3>
          <span className="rounded-full border border-border px-2 py-0.5 text-sm font-medium">
            {t('unverified')}
          </span>
        </header>
        <p className="text-sm text-text-muted">
          {known ? (
            <>
              <time dateTime={hazard.observed_at}>
                {t('section.observedOn', {
                  date: format.dateTime(new Date(observed), { dateStyle: 'medium' }),
                })}
              </time>
              {' · '}
              {t('section.age', { days })}
            </>
          ) : (
            t('unknown')
          )}
        </p>
        <p className="whitespace-pre-line">{hazard.text}</p>
        <p className="text-sm text-text-muted">
          {t('section.author', { name: hazard.author.display_name || t('unknown') })}
          {' · '}
          <span data-testid="hazard-confirmations">
            {t('section.confirmations', { count: hazard.confirmations })}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={mutation.isPending || confirmed}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending
              ? t('section.confirming')
              : confirmed
                ? t('section.confirmed')
                : t('section.confirm')}
          </Button>
          <FlagButton target={{ type: 'hazard', id: hazard.id }} />
        </div>
        {confirmed ? (
          <p role="status" className="text-sm">
            {t('section.confirmedStatus')}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {error}
          </p>
        ) : null}
      </article>
    </li>
  );
}

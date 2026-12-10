'use client';

import { Button, Callout, Dialog, EmptyState, UnknownValue } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { SendToGarmin } from '@/features/device-send/SendToGarmin';
import {
  deletePlan,
  fetchPlansPage,
  type PlanSummary,
  plansKey,
} from '@/features/planner-save/api';
import { Link } from '@/i18n/navigation';

/** The "Plans" tab of `/saved`: the user's plans, newest change first. */
export function PlansTab() {
  const t = useTranslations('planner-save');
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<PlanSummary | null>(null);
  const query = useInfiniteQuery({
    queryKey: plansKey,
    queryFn: ({ pageParam, signal }) => fetchPlansPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deletePlan(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: plansKey }),
  });

  if (query.isPending) {
    return (
      <p role="status" data-slot="plans-tab">
        {t('list.loading')}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div data-slot="plans-tab">
        <Callout variant="critical" title={t('list.loadFailed')}>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {t('list.retry')}
          </Button>
        </Callout>
      </div>
    );
  }

  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <div data-slot="plans-tab">
        <EmptyState
          title={t('list.empty')}
          illustration="/illustrations/plans.svg"
          action={
            <Link
              href="/plan"
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
            >
              {t('list.create')}
            </Link>
          }
        />
      </div>
    );
  }

  function confirmRemoval() {
    if (!removing) return;
    remove.mutate(removing.id);
    setRemoving(null);
  }

  return (
    <div data-slot="plans-tab" className="flex flex-col gap-4">
      {remove.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('list.removeFailed')}
        </p>
      ) : null}
      <ul aria-label={t('list.label')} className="flex flex-col gap-3">
        {items.map((plan) => (
          <PlanCard key={plan.id} plan={plan} onRemove={() => setRemoving(plan)} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('list.loadMore')}
        </Button>
      ) : null}
      <Dialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        title={t('remove.title')}
        description={removing ? t('remove.body', { name: removing.name }) : undefined}
        closeLabel={t('remove.close')}
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>
            {t('remove.cancel')}
          </Button>
          <Button type="button" variant="danger" onClick={confirmRemoval}>
            {t('remove.confirm')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function PlanCard({ plan, onRemove }: { plan: PlanSummary; onRemove: () => void }) {
  const t = useTranslations('planner-save');
  const tDevice = useTranslations('device-send');
  const format = useFormatter();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const unknown = <UnknownValue label={t('list.unknown')} />;
  const { length_m: length, ascent_m: ascent } = plan.stats;

  async function copyLink() {
    if (!plan.share_url) return;
    try {
      await navigator.clipboard.writeText(plan.share_url);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text">
      <article aria-labelledby={`plan-${plan.id}`} className="flex flex-col gap-2">
        <h3 id={`plan-${plan.id}`} className="text-base font-semibold">
          {plan.name}
        </h3>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <div>
            <dt className="text-text-muted">{t('list.length')}</dt>
            <dd className="font-medium">
              {length === null
                ? unknown
                : t('list.lengthKm', {
                    value: format.number(length / 1000, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }),
                  })}
            </dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('list.ascent')}</dt>
            <dd className="font-medium">
              {ascent === null
                ? unknown
                : t('list.ascentM', { value: format.number(Math.round(ascent)) })}
            </dd>
          </div>
        </dl>
        <p className="text-sm text-text-muted">
          {t('list.modifiedOn', {
            date: format.dateTime(new Date(plan.updated_at), { dateStyle: 'medium' }),
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/plan?plan=${encodeURIComponent(plan.id)}`}
            aria-label={t('list.openLabel', { name: plan.name })}
            className="inline-flex min-h-11 items-center rounded-md border border-border-strong px-4 font-medium"
          >
            {t('list.open')}
          </Link>
          {plan.visibility === 'link' && plan.share_url ? (
            <Button
              type="button"
              variant="secondary"
              aria-label={t('list.copyLinkLabel', { name: plan.name })}
              onClick={() => void copyLink()}
            >
              {copied ? t('copied') : t('copyLink')}
            </Button>
          ) : null}
          <SendToGarmin
            source={{ plan_id: plan.id }}
            name={plan.name}
            label={tDevice('sendLabel', { name: plan.name })}
          />
          <Button
            type="button"
            variant="secondary"
            aria-label={t('list.removeLabel', { name: plan.name })}
            onClick={onRemove}
          >
            {t('list.remove')}
          </Button>
        </div>
        {copyFailed ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('errors.copyFailed')}
          </p>
        ) : null}
      </article>
    </li>
  );
}

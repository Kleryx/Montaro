'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { fetchPlansPage, plansKey } from '@/features/planner-save/api';
import { fetchReceived, leavePlan, receivedKey } from '@/features/planner-save/shareApi';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

const LINK_CLASS =
  'inline-flex min-h-11 items-center rounded-md border border-border-strong px-4 font-medium';

/** "My plans" in the planner: the plans I saved and the ones that were shared with me. */
export function MyPlansPanel() {
  const t = useTranslations('plan-share');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const mine = useQuery({
    queryKey: [...plansKey, 'panel'],
    queryFn: ({ signal }) => fetchPlansPage(null, signal),
    retry: false,
  });
  const received = useQuery({
    queryKey: receivedKey,
    queryFn: ({ signal }) => fetchReceived(signal),
    retry: false,
  });
  const leave = useMutation({
    mutationFn: (id: string) => leavePlan(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: receivedKey }),
  });

  // Signed-out visitors have no plans to list: the panel stays out of the way.
  const signedOut = [mine.error, received.error].some(
    (e) => e instanceof ApiError && e.status === 401,
  );
  if (signedOut) return null;

  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });

  return (
    <section aria-labelledby="my-plans-heading" className="space-y-3">
      <h2 id="my-plans-heading" className="text-lg font-semibold">
        {t('mine.title')}
      </h2>
      {mine.isError || received.isError ? (
        <Callout variant="critical" title={t('mine.loadFailed')}>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void mine.refetch();
              void received.refetch();
            }}
          >
            {t('mine.retry')}
          </Button>
        </Callout>
      ) : null}
      {mine.isPending || received.isPending ? <p role="status">{t('mine.loading')}</p> : null}

      <h3 className="font-semibold">{t('mine.saved')}</h3>
      {mine.data && mine.data.items.length === 0 ? (
        <p className="text-sm text-text-muted">{t('mine.empty')}</p>
      ) : null}
      <ul aria-label={t('mine.saved')} className="space-y-2">
        {mine.data?.items.map((plan) => (
          <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {plan.name}{' '}
              <span className="text-sm text-text-muted">{date(plan.updated_at)}</span>
            </span>
            <Link
              href={`/plan?plan=${encodeURIComponent(plan.id)}`}
              aria-label={t('mine.openLabel', { name: plan.name })}
              className={LINK_CLASS}
            >
              {t('mine.open')}
            </Link>
          </li>
        ))}
      </ul>

      <h3 className="font-semibold">{t('mine.received')}</h3>
      {received.data && received.data.items.length === 0 ? (
        <p className="text-sm text-text-muted">{t('mine.receivedEmpty')}</p>
      ) : null}
      {leave.isError ? (
        <p role="alert" className="text-sm font-medium text-critical-text">
          {t('mine.leaveFailed')}
        </p>
      ) : null}
      <ul aria-label={t('mine.received')} className="space-y-2">
        {received.data?.items.map(({ plan, from_user: from, shared_at: sharedAt }) => (
          <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {plan.name}{' '}
              <span className="text-sm text-text-muted">
                {from
                  ? t('mine.from', { name: from.display_name, date: date(sharedAt) })
                  : t('mine.fromUnknown', { date: date(sharedAt) })}
              </span>
            </span>
            <span className="flex gap-2">
              <Link
                href={`/plan?plan=${encodeURIComponent(plan.id)}`}
                aria-label={t('mine.openLabel', { name: plan.name })}
                className={LINK_CLASS}
              >
                {t('mine.open')}
              </Link>
              <Button
                type="button"
                variant="secondary"
                aria-label={t('mine.leaveLabel', { name: plan.name })}
                disabled={leave.isPending}
                onClick={() => leave.mutate(plan.id)}
              >
                {t('mine.leave')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

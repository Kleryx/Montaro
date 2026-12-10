'use client';

import {
  Badge,
  Button,
  Callout,
  Dialog,
  EmptyState,
  SegmentedControl,
  Skeleton,
} from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { orgErrorKey } from '../org-verification/errors';
import { type OrgStatus, STATUSES } from '../org-verification/schemas';

import { adminOrgsKey, approveRequest, listOrgRequests, rejectRequest } from './client';
import { type AdminOrgRequest, GRANTED_ROLE } from './schemas';

const TONES: Record<OrgStatus, 'warning' | 'brand' | 'critical'> = {
  pending: 'warning',
  approved: 'brand',
  rejected: 'critical',
};

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

interface Outcome {
  variant: 'info' | 'warning' | 'critical';
  title: string;
  body?: string;
}

function RejectForm({
  item,
  onDone,
  onCancel,
}: {
  item: AdminOrgRequest;
  onDone: (decided: AdminOrgRequest) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('org-verification');
  const id = useId();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    if (!note.trim()) {
      setMissing(true);
      return;
    }
    setMissing(false);
    setPending(true);
    try {
      onDone(await rejectRequest(item.id, note.trim()));
    } catch (failure) {
      setAlert(t(`errors.${orgErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="font-semibold">
          {t('admin.rejectNote')}
        </label>
        <textarea
          id={id}
          rows={4}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? `${id}-error` : undefined}
          className={fieldClass}
        />
        {missing ? (
          <p id={`${id}-error`} role="alert" className="text-sm text-critical-text">
            {t('admin.rejectNoteRequired')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? t('admin.rejecting') : t('admin.rejectSubmit')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          {t('admin.cancel')}
        </Button>
      </div>
    </form>
  );
}

function RequestCard({
  item,
  onDecided,
}: {
  item: AdminOrgRequest;
  onDecided: (decided: AdminOrgRequest) => Promise<void>;
}) {
  const t = useTranslations('org-verification');
  const format = useFormatter();
  const [rejecting, setRejecting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  const titleId = useId();

  async function approve() {
    setAlert(null);
    setApproving(true);
    try {
      await onDecided(await approveRequest(item.id));
    } catch (failure) {
      setAlert(t(`errors.${orgErrorKey(failure)}`));
    } finally {
      setApproving(false);
    }
  }

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-md border border-border p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className="text-lg font-semibold">
          {item.org_name}
        </h2>
        <Badge tone={TONES[item.status]}>{t(`statuses.${item.status}`)}</Badge>
        {item.notified === false ? <Badge tone="warning">{t('admin.notifiedFailed')}</Badge> : null}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p>{t('admin.orgType', { type: t(`orgTypes.${item.org_type}`) })}</p>
        <p>
          {item.user
            ? t('admin.applicant', { name: item.user.display_name, email: item.user.email })
            : t('admin.applicantDeleted')}
        </p>
        <p>
          {item.scope
            ? t('admin.scope', {
                type: t(`scopeTypes.${item.scope.type}`),
                name: item.scope.name ?? t('unknown'),
              })
            : t('admin.noScope')}
        </p>
        <p>
          <span className="font-semibold">{t('admin.proofUrl')}: </span>
          {item.proof_url ? (
            <a
              href={item.proof_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="break-all underline underline-offset-4"
            >
              {item.proof_url}
            </a>
          ) : (
            t('admin.noProof')
          )}
        </p>
        <p className="whitespace-pre-line">
          <span className="font-semibold">{t('admin.message')}: </span>
          {item.message ?? t('admin.noMessage')}
        </p>
        <p className="text-text-muted">{t('admin.sentOn', { date: when(item.created_at) })}</p>
        {item.decided_at ? (
          <p className="text-text-muted">{t('admin.decidedOn', { date: when(item.decided_at) })}</p>
        ) : null}
        {item.note ? <p>{t('admin.note', { note: item.note })}</p> : null}
      </div>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {item.status === 'pending' ? (
        <>
          <p className="text-sm">
            {t('admin.grants', { role: t(`admin.roles.${GRANTED_ROLE[item.org_type]}`) })}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={() => void approve()}
              disabled={approving || !item.user}
              aria-label={t('admin.approveFor', { name: item.org_name })}
            >
              {approving ? t('admin.approving') : t('admin.approve')}
            </Button>
            <Dialog
              open={rejecting}
              onOpenChange={setRejecting}
              title={t('admin.rejectTitle')}
              description={t('admin.rejectDescription')}
              closeLabel={t('admin.close')}
              trigger={
                <Button
                  type="button"
                  variant="danger"
                  disabled={!item.user}
                  aria-label={t('admin.rejectFor', { name: item.org_name })}
                >
                  {t('admin.reject')}
                </Button>
              }
            >
              <RejectForm
                item={item}
                onCancel={() => setRejecting(false)}
                onDone={(decided) => {
                  setRejecting(false);
                  void onDecided(decided);
                }}
              />
            </Dialog>
          </div>
        </>
      ) : null}
    </li>
  );
}

const FILTERS = ['pending', ...STATUSES.filter((s) => s !== 'pending'), 'all'] as const;

/** `/admin/organizations`: the verification queue; approve or reject with a note (admin only). */
export function OrgsPage() {
  const t = useTranslations('org-verification');
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<OrgStatus | 'all'>('pending');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const status = filter === 'all' ? null : filter;
  const requests = useInfiniteQuery({
    queryKey: adminOrgsKey(status),
    queryFn: ({ pageParam, signal }) => listOrgRequests(status, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = requests.data?.pages.flatMap((page) => page.items) ?? [];

  async function decided(item: AdminOrgRequest) {
    const name = item.org_name;
    const title = t(item.status === 'approved' ? 'admin.approved' : 'admin.rejected', { name });
    setOutcome(
      item.notified === false
        ? { variant: 'warning', title, body: t('admin.notNotified') }
        : { variant: 'info', title },
    );
    await queryClient.invalidateQueries({ queryKey: ['admin', 'org-requests'] });
  }

  return (
    <AdminSection path="organizations">
      <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
      <p className="mt-2 text-text-muted">{t('admin.intro')}</p>
      <p className="mt-1 text-text-muted">{t('manualNotice')}</p>
      <div className="mt-4">
        <SegmentedControl
          label={t('admin.filter')}
          value={filter}
          onValueChange={(value) => setFilter(value as OrgStatus | 'all')}
          options={FILTERS.map((value) => ({
            value,
            label: value === 'all' ? t('admin.filterAll') : t(`statuses.${value}`),
          }))}
        />
      </div>
      <div className="mt-4 flex flex-col gap-4" aria-live="polite">
        {outcome ? (
          <Callout variant={outcome.variant} title={outcome.title}>
            {outcome.body}
          </Callout>
        ) : null}
        {requests.isPending ? <Skeleton className="h-32" label={t('admin.loading')} /> : null}
        {requests.isError ? (
          <Callout variant="critical" title={t('admin.loadError')}>
            <Button variant="secondary" onClick={() => void requests.refetch()}>
              {t('admin.retry')}
            </Button>
          </Callout>
        ) : null}
        {requests.isSuccess && items.length === 0 ? (
          <EmptyState illustration="/illustrations/admin.svg" title={t('admin.empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-3">
            {items.map((item) => (
              <RequestCard key={item.id} item={item} onDecided={decided} />
            ))}
          </ul>
        ) : null}
        {requests.hasNextPage ? (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => void requests.fetchNextPage()}
            disabled={requests.isFetchingNextPage}
          >
            {t('admin.loadMore')}
          </Button>
        ) : null}
      </div>
    </AdminSection>
  );
}

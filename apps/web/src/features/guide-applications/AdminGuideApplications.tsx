'use client';

import { Badge, Button, Callout, EmptyState, SegmentedControl } from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import { ADMIN_TEXTAREA } from '../admin-shell/ui';

import {
  adminKey,
  type AdminApplication,
  attestationLink,
  decide,
  listAdmin,
  type Status,
  STATUSES,
} from './api';
import { fill, useCopy } from './copy';

const TONES: Record<Status, 'warning' | 'brand' | 'critical' | 'neutral'> = {
  uploading: 'neutral',
  pending: 'warning',
  approved: 'brand',
  rejected: 'critical',
  revoked: 'critical',
};

type Action = 'approve' | 'reject' | 'revoke';

function DecisionForm({
  item,
  action,
  onDone,
  onCancel,
}: {
  item: AdminApplication;
  action: Action;
  onDone: () => void;
  onCancel: () => void;
}) {
  const c = useCopy();
  const a = c.admin;
  const id = useId();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const label = { approve: a.noteApprove, reject: a.noteReject, revoke: a.noteRevoke }[action];

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    if (!note.trim()) {
      setMissing(true);
      return;
    }
    setPending(true);
    try {
      await decide(item.id, action, note.trim());
      onDone();
    } catch (failure) {
      setAlert(failure instanceof ApiError && failure.status === 409 ? a.conflict : a.actionError);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={1000}
        value={note}
        aria-invalid={missing ? true : undefined}
        onChange={(e) => setNote(e.target.value)}
        className={ADMIN_TEXTAREA}
      />
      {missing ? (
        <p role="alert" className="text-sm text-critical-text">
          {a.noteMissing}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {a.confirm}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {a.cancel}
        </Button>
      </div>
    </form>
  );
}

function Row({ item, onChanged }: { item: AdminApplication; onChanged: () => void }) {
  const c = useCopy();
  const a = c.admin;
  const format = useFormatter();
  const [action, setAction] = useState<Action | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });

  async function openAttestation() {
    setAlert(null);
    try {
      const link = await attestationLink(item.id);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch {
      setAlert(a.attestationError);
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{item.display_name}</span>
        <Badge tone={TONES[item.status]}>{c.apply.mine.status[item.status]}</Badge>
        <span className="text-sm text-text-muted">{date(item.created_at)}</span>
      </div>
      <p className="text-sm">
        {item.user
          ? fill(a.applicant, { name: item.user.display_name, email: item.user.email })
          : a.deletedApplicant}
      </p>
      <p className="text-sm">{fill(a.experience, { count: item.years_experience })}</p>
      <p className="text-sm">{fill(a.certification, { value: item.certification_label })}</p>
      {item.verification_note ? (
        <p className="text-sm">{fill(a.verificationNote, { note: item.verification_note })}</p>
      ) : null}
      {item.note ? <p className="text-sm">{fill(c.apply.mine.note, { note: item.note })}</p> : null}
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {item.attestation_content_type ? (
        <div>
          <Button variant="secondary" onClick={() => void openAttestation()}>
            {a.openAttestation}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-text-muted">{a.noAttestation}</p>
      )}
      {action ? (
        <DecisionForm
          item={item}
          action={action}
          onCancel={() => setAction(null)}
          onDone={() => {
            setAction(null);
            onChanged();
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {item.status === 'pending' ? (
            <>
              <Button onClick={() => setAction('approve')}>{a.approve}</Button>
              <Button variant="secondary" onClick={() => setAction('reject')}>
                {a.reject}
              </Button>
            </>
          ) : null}
          {item.status === 'approved' ? (
            <Button variant="secondary" onClick={() => setAction('revoke')}>
              {a.revoke}
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** A section of the admin organizations page: the queue of guide applications. */
export function AdminGuideApplications() {
  const c = useCopy();
  const a = c.admin;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status | null>('pending');
  const query = useInfiniteQuery({
    queryKey: adminKey(status),
    queryFn: ({ pageParam, signal }) => listAdmin(status, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const options = [
    { value: 'all', label: a.all },
    ...STATUSES.filter((s) => s !== 'uploading').map((s) => ({
      value: s,
      label: c.apply.mine.status[s],
    })),
  ];
  return (
    <section aria-labelledby="guide-queue-title" className="mx-auto flex max-w-page-wide flex-col gap-3 p-4">
      <h2 id="guide-queue-title" className="text-xl font-semibold">
        {a.title}
      </h2>
      <p className="text-sm">{a.intro}</p>
      <SegmentedControl
        label={a.filter}
        value={status ?? 'all'}
        onValueChange={(value) => setStatus(value === 'all' ? null : (value as Status))}
        options={options}
      />
      <div aria-busy={query.isFetching}>
        {query.isPending ? (
          <p role="status">{c.loading}</p>
        ) : query.isError ? (
          <Callout variant="critical" title={a.loadError}>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {c.retry}
            </Button>
          </Callout>
        ) : items.length === 0 ? (
          <EmptyState title={a.empty} headingLevel={3} illustration="/illustrations/admin.svg" />
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <Row
                key={item.id}
                item={item}
                onChanged={() => void queryClient.invalidateQueries({ queryKey: ['guide-applications'] })}
              />
            ))}
          </ul>
        )}
        {query.hasNextPage ? (
          <Button variant="secondary" onClick={() => void query.fetchNextPage()}>
            {a.more}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

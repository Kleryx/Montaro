'use client';

import { Badge, Button, Callout, EmptyState, Select, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { useAdminAccess } from '../admin-shell/AdminAccess';
import { AdminPageHeader } from '../admin-shell/ui';

import { feedbackNotesKey, listNotes, updateNote } from './client';
import { type FeedbackNote, NOTE_STATUSES, type NoteStatus } from './schemas';

function NoteRow({ note }: { note: FeedbackNote }) {
  const t = useTranslations('feedback-notes');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (status: NoteStatus) => updateNote(note.id, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'feedback-notes'] }),
  });
  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
        <Badge tone={note.type === 'bug' ? 'critical' : 'neutral'}>{t(`types.${note.type}`)}</Badge>
        <span>
          {format.dateTime(new Date(note.created_at), { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
        <span>· {note.author.display_name ?? t('admin.unknownAuthor')}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap">{note.text}</p>
      <p className="mt-2 text-sm break-all">
        <a href={note.url} className="underline underline-offset-4">
          {note.page_title ? `${note.page_title} — ` : ''}
          {note.url}
        </a>
      </p>
      <p className="mt-1 text-xs text-text-muted">
        {[note.context.locale, note.context.theme, note.context.viewport]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {note.issue_url ? (
        <p className="mt-1 text-sm">
          {t('admin.issue')}:{' '}
          <a href={note.issue_url} className="underline underline-offset-4" rel="noreferrer">
            {note.issue_url}
          </a>
        </p>
      ) : null}
      <div className="mt-3 max-w-xs">
        <Select
          label={t('admin.status')}
          value={note.status}
          onValueChange={(value) => change.mutate(value as NoteStatus)}
          options={NOTE_STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) }))}
          disabled={change.isPending}
        />
      </div>
      <div role="status">
        {change.isError ? (
          <Callout className="mt-2" variant="critical" title={t('errors.updateFailed')} />
        ) : null}
      </div>
    </li>
  );
}

/** `/admin/feedback`: the notes the team wrote while testing, with their status. */
export function FeedbackNotesPage() {
  const t = useTranslations('feedback-notes');
  const admin = useTranslations('admin');
  const { roles } = useAdminAccess();
  const [status, setStatus] = useState<NoteStatus | 'all'>('nou');
  const isAdmin = roles.includes('admin');

  const notes = useInfiniteQuery({
    queryKey: feedbackNotesKey(status),
    queryFn: ({ pageParam, signal }) => listNotes(status, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled: isAdmin,
  });

  if (!isAdmin) {
    return (
      <Callout variant="warning" title={admin('access.forbiddenTitle')}>
        {admin('access.forbiddenSection')}
      </Callout>
    );
  }

  const items = notes.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section>
      <AdminPageHeader title={t('admin.title')} description={t('admin.intro')} />
      <div className="mt-4 max-w-xs">
        <Select
          label={t('admin.filter')}
          value={status}
          onValueChange={(value) => setStatus(value as NoteStatus | 'all')}
          options={[
            { value: 'all', label: t('admin.all') },
            ...NOTE_STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) })),
          ]}
        />
      </div>
      <div className="mt-4" aria-live="polite">
        {notes.isPending ? <Skeleton className="h-32" label={t('admin.loading')} /> : null}
        {notes.isError ? (
          <Callout variant="critical" title={t('admin.loadFailed')}>
            <Button variant="secondary" onClick={() => void notes.refetch()}>
              {t('admin.retry')}
            </Button>
          </Callout>
        ) : null}
        {notes.isSuccess && items.length === 0 ? (
          <EmptyState illustration="/illustrations/admin.svg" title={t('admin.empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {items.map((note) => (
              <NoteRow key={note.id} note={note} />
            ))}
          </ul>
        ) : null}
        {notes.hasNextPage ? (
          <Button
            className="mt-4"
            variant="secondary"
            onClick={() => void notes.fetchNextPage()}
            disabled={notes.isFetchingNextPage}
          >
            {t('admin.loadMore')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

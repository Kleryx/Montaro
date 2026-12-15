'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { useId, useState } from 'react';

import {
  type AdminEvent,
  adminEventsKey,
  EVENT_STATUSES,
  type EventStatus,
  isHttpUrl,
  listAdminEvents,
  MAX,
  updateAdminEvent,
} from '@/features/events/client';
import { useEventsText } from '@/features/events/EventsPage';
import { EventsMap } from '@/features/events/EventsMap';
import { AdminSection } from '@/features/admin-shell/AdminSection';
import { ADMIN_TEXTAREA, AdminPageHeader } from '@/features/admin-shell/ui';
import { ApiError } from '@/lib/api';

const TONE: Record<EventStatus, 'warning' | 'accent' | 'critical'> = {
  pending: 'warning',
  approved: 'accent',
  rejected: 'critical',
};

function Card({
  event,
  onSelect,
  selected,
}: {
  event: AdminEvent;
  onSelect: () => void;
  selected: boolean;
}) {
  const text = useEventsText();
  const a = text.admin;
  const format = useFormatter();
  const queryClient = useQueryClient();
  const noteId = useId();
  const [note, setNote] = useState(event.note ?? '');
  const [saved, setSaved] = useState(false);
  const day = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeZone: 'UTC' });
  const save = useMutation({
    mutationFn: (status: EventStatus) =>
      updateAdminEvent(event.id, { status, note: note.trim() || null }),
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'events'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    },
    onError: () => setSaved(false),
  });
  const error =
    save.error instanceof ApiError && save.error.status === 403 ? a.forbidden : a.saveError;
  return (
    <li
      className={`rounded-card border bg-surface p-4 shadow-card ${selected ? 'border-brand ring-2 ring-brand/40' : 'border-border'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold break-words">{event.title}</h3>
        <Badge tone="brand">{text.kinds[event.kind]}</Badge>
        <Badge tone={TONE[event.status]}>{text.statuses[event.status]}</Badge>
      </div>
      <dl className="mt-2 grid gap-1 text-sm">
        <div>
          <dt className="inline font-medium">{text.date}: </dt>
          <dd className="inline">
            {day(event.starts_on)}
            {event.ends_on ? ` – ${day(event.ends_on)}` : ''}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">{text.place}: </dt>
          <dd className="inline">{event.place_name}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{text.organizer}: </dt>
          <dd className="inline">{event.organizer_name}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{a.proposed}: </dt>
          <dd className="inline">{day(event.created_at)}</dd>
        </div>
        {event.description ? <div>{event.description}</div> : null}
        <div>
          {isHttpUrl(event.official_url) ? (
            <a
              href={event.official_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="font-medium text-brand underline break-all"
            >
              {event.official_url}
            </a>
          ) : (
            event.official_url
          )}
        </div>
      </dl>
      <Button variant="secondary" className="mt-2 min-h-11" onClick={onSelect}>
        {text.mapLabel}
      </Button>
      <div className="mt-3 grid gap-2">
        <label htmlFor={noteId} className="text-sm font-medium">
          {a.note}
        </label>
        <textarea
          id={noteId}
          className={ADMIN_TEXTAREA}
          rows={2}
          maxLength={MAX.note}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="text-sm text-text-muted">{a.noteHint}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={save.isPending || event.status === 'approved'}
            onClick={() => {
              setSaved(false);
              save.mutate('approved');
            }}
          >
            {save.isPending ? a.saving : a.approve}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={save.isPending || event.status === 'rejected'}
            onClick={() => {
              setSaved(false);
              save.mutate('rejected');
            }}
          >
            {a.reject}
          </Button>
        </div>
        <div role="status">
          {saved ? <p className="text-sm">{a.saved}</p> : null}
          {save.isError ? <Callout variant="critical" title={error} /> : null}
        </div>
      </div>
    </li>
  );
}

/** `/admin/events`: the verification queue. Nothing is public until it is approved here. */
export function AdminEventsPage() {
  const text = useEventsText();
  const a = text.admin;
  const [status, setStatus] = useState<EventStatus>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const events = useQuery({
    queryKey: adminEventsKey(status),
    queryFn: ({ signal }) => listAdminEvents(status, signal),
  });
  const items = events.data?.items ?? [];
  return (
    <AdminSection path="events">
      <div className="grid gap-4">
        <AdminPageHeader title={a.title} description={a.intro} />
        <div className="flex flex-col gap-1">
          <label htmlFor="admin-events-status" className="text-sm font-medium">
            {a.status}
          </label>
          <select
            id="admin-events-status"
            className="mt-ease min-h-11 max-w-xs rounded-control border-[1.5px] border-border bg-surface px-3.5 text-base text-text"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as EventStatus);
              setSelectedId(null);
            }}
          >
            {EVENT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {text.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <div aria-live="polite" className="grid gap-4">
          {events.isPending ? <Skeleton className="h-32" label={text.loading} /> : null}
          {events.isError ? (
            <Callout
              variant="critical"
              title={
                events.error instanceof ApiError && events.error.status === 403
                  ? a.forbidden
                  : text.loadError
              }
            >
              <Button variant="secondary" onClick={() => void events.refetch()}>
                {text.retry}
              </Button>
            </Callout>
          ) : null}
          {events.isSuccess ? (
            <>
              <p className="text-sm font-medium">{a.count(items.length)}</p>
              {items.length === 0 ? (
                <EmptyState title={a.emptyQueue} headingLevel={2} />
              ) : (
                <>
                  <EventsMap events={items} selectedId={selectedId} label={text.mapLabel} />
                  <ul aria-label={text.listLabel} className="grid gap-3">
                    {items.map((event) => (
                      <Card
                        key={event.id}
                        event={event}
                        selected={event.id === selectedId}
                        onSelect={() => setSelectedId(event.id)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </AdminSection>
  );
}

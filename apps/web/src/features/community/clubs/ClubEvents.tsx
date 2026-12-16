'use client';

import { Button, EmptyState, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { type PickedPlace, PlacePicker } from '../PlacePicker';
import {
  answerEvent,
  type Club,
  type ClubEvent,
  createEvent,
  deleteEvent,
  eventsKey,
  fetchEvents,
  MAX_EVENT_DESCRIPTION,
  MAX_EVENT_PLACE,
  MAX_EVENT_TITLE,
  RSVPS,
} from './api';
import { ClubError, isStaff, TEXTAREA_CLASS } from './shared';

function NewEvent({ club, onDone }: { club: Club; onDone: () => void }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [place, setPlace] = useState('');
  const [description, setDescription] = useState('');
  const [trail, setTrail] = useState<PickedPlace | null>(null);
  const descId = useId();
  const create = useMutation({
    mutationFn: () =>
      createEvent(club.id, {
        title: title.trim(),
        // The browser gives the local time of the person; the server keeps it in UTC.
        starts_at: new Date(startsAt).toISOString(),
        place_name: place.trim() || null,
        description: description.trim() || null,
        trail_id: trail?.id ?? null,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: eventsKey(club.id) });
      onDone();
    },
  });
  const ready = title.trim().length > 0 && startsAt !== '' && !Number.isNaN(new Date(startsAt).getTime());
  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (ready && !create.isPending) create.mutate();
      }}
    >
      <Input label={t('events.title')} value={title} maxLength={MAX_EVENT_TITLE} required onChange={(event) => setTitle(event.target.value)} />
      <Input label={t('events.startsAt')} type="datetime-local" value={startsAt} required onChange={(event) => setStartsAt(event.target.value)} />
      <Input label={t('events.place')} value={place} maxLength={MAX_EVENT_PLACE} hint={t('events.placeHint')} onChange={(event) => setPlace(event.target.value)} />
      <PlacePicker value={trail} onChange={setTrail} onlyTrails label={t('events.trail')} />
      <div className="flex flex-col gap-1">
        <label htmlFor={descId} className="text-sm font-medium">
          {t('events.description')}
        </label>
        <textarea id={descId} rows={3} maxLength={MAX_EVENT_DESCRIPTION} value={description} onChange={(event) => setDescription(event.target.value)} className={TEXTAREA_CLASS} />
      </div>
      {create.isError ? <ClubError error={create.error} title={t('events.createFailed')} /> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={!ready || create.isPending}>
          {create.isPending ? t('events.creating') : t('events.create')}
        </Button>
      </div>
    </form>
  );
}

function EventItem({ club, event }: { club: Club; event: ClubEvent }) {
  const t = useTranslations('community-clubs');
  const format = useFormatter();
  const client = useQueryClient();
  const answer = useMutation({
    mutationFn: (status: (typeof RSVPS)[number]) => answerEvent(club.id, event.id, status),
    onSuccess: () => void client.invalidateQueries({ queryKey: eventsKey(club.id) }),
  });
  const remove = useMutation({
    mutationFn: () => deleteEvent(club.id, event.id),
    onSuccess: () => void client.invalidateQueries({ queryKey: eventsKey(club.id) }),
  });
  return (
    <li className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
      <h3 className="text-lg font-semibold">{event.title}</h3>
      <p className="text-sm text-text-muted">
        <time dateTime={event.starts_at}>
          {format.dateTime(new Date(event.starts_at), { dateStyle: 'full', timeStyle: 'short' })}
        </time>
        {' · '}
        {event.place_name ?? t('unknown')}
      </p>
      {event.description ? <p className="whitespace-pre-line">{event.description}</p> : null}
      <p className="flex flex-wrap gap-3 text-sm">
        {event.trail ? (
          <>
            <Link
              href={event.trail.slug ? `/trails/${encodeURIComponent(event.trail.slug)}` : '/explore'}
              className="font-semibold text-brand underline"
            >
              {t('events.openTrail', { name: event.trail.name ?? t('unknown') })}
            </Link>
            {event.trail.slug ? (
              <Link
                href={`/plan?from_trail=${encodeURIComponent(event.trail.slug)}`}
                className="font-semibold text-brand underline"
              >
                {t('events.planIt')}
              </Link>
            ) : null}
          </>
        ) : null}
        {event.event ? (
          <Link href="/events" className="font-semibold text-brand underline">
            {t('events.openEvent', { name: event.event.name ?? t('unknown') })}
          </Link>
        ) : null}
      </p>
      <p className="text-sm text-text-muted">
        {t('events.counts', { going: event.going_count, maybe: event.maybe_count })}
      </p>
      <div role="group" aria-label={t('events.answer')} className="flex flex-wrap gap-2">
        {RSVPS.map((status) => (
          <Button
            key={status}
            variant={event.my_rsvp === status ? 'primary' : 'secondary'}
            aria-pressed={event.my_rsvp === status}
            disabled={answer.isPending}
            onClick={() => answer.mutate(status)}
          >
            {t(`events.rsvp.${status}`)}
          </Button>
        ))}
        {isStaff(club.my_role) ? (
          <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t('events.delete')}
          </Button>
        ) : null}
      </div>
      {answer.isError ? <ClubError error={answer.error} title={t('events.answerFailed')} /> : null}
      {remove.isError ? <ClubError error={remove.error} title={t('events.deleteFailed')} /> : null}
    </li>
  );
}

/** The events of a club. Admins and moderators add them; a linked trail opens in the planner. */
export function ClubEvents({ club }: { club: Club }) {
  const t = useTranslations('community-clubs');
  const [writing, setWriting] = useState(false);
  const query = useQuery({
    queryKey: eventsKey(club.id),
    queryFn: ({ signal }) => fetchEvents(club.id, signal),
  });
  let body;
  if (query.isPending) body = <Skeleton className="h-32" label={t('loading')} />;
  else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('events.loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else if (query.data.items.length === 0) {
    body = <EmptyState title={t('events.empty.title')} description={t('events.empty.text')} />;
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {query.data.items.map((event) => (
          <EventItem key={event.id} club={club} event={event} />
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {isStaff(club.my_role) ? (
        writing ? (
          <NewEvent club={club} onDone={() => setWriting(false)} />
        ) : (
          <Button className="self-start" onClick={() => setWriting(true)}>
            {t('events.new')}
          </Button>
        )
      ) : null}
      <p className="text-sm text-text-muted">
        {t('events.publicHint')}{' '}
        <Link href="/events" className="font-semibold text-brand underline">
          {t('events.allEvents')}
        </Link>
      </p>
      {body}
    </div>
  );
}

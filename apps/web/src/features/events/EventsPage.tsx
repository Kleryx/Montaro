'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale } from 'next-intl';
import { useMemo, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { EVENT_KINDS, type EventKind, eventsKey, isHttpUrl, listEvents, type MountainEvent } from './client';
import { EventForm } from './EventForm';
import { EventsMap } from './EventsMap';
import { EVENTS_TEXT, type EventsLocale, type EventsText } from './text';

export function useEventsText(): EventsText {
  const locale = useLocale();
  return EVENTS_TEXT[(locale === 'en' ? 'en' : 'ro') as EventsLocale];
}

function EventCard({
  event,
  text,
  selected,
  onSelect,
}: {
  event: MountainEvent;
  text: EventsText;
  selected: boolean;
  onSelect: () => void;
}) {
  const format = useFormatter();
  const day = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'long', timeZone: 'UTC' });
  const when = event.ends_on ? `${day(event.starts_on)} – ${day(event.ends_on)}` : day(event.starts_on);
  return (
    <li
      data-selected={selected}
      className={`rounded-card border bg-surface p-4 shadow-card ${selected ? 'border-brand ring-2 ring-brand/40' : 'border-border'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold break-words">{event.title}</h3>
        <Badge tone="brand">{text.kinds[event.kind]}</Badge>
      </div>
      <dl className="mt-2 grid gap-1 text-sm">
        <div>
          <dt className="inline font-medium">{text.date}: </dt>
          <dd className="inline">{when}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{text.place}: </dt>
          <dd className="inline">{event.place_name}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{text.organizer}: </dt>
          <dd className="inline">{event.organizer_name || text.unknown}</dd>
        </div>
      </dl>
      {event.description ? <p className="mt-2 text-sm">{event.description}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {isHttpUrl(event.official_url) ? (
          <a
            href={event.official_url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex min-h-11 items-center font-medium text-brand underline"
          >
            {text.official}
            <span className="sr-only"> ({text.officialHint})</span>
          </a>
        ) : null}
        <Button variant="secondary" className="min-h-11" onClick={onSelect}>
          {text.mapLabel}
        </Button>
      </div>
    </li>
  );
}

/** `/events`: approved mountain events, on a list and on the map, and the proposal form. */
export function EventsPage() {
  const text = useEventsText();
  const { user, status } = useSession();
  const [kind, setKind] = useState<EventKind | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const events = useQuery({
    queryKey: eventsKey(kind),
    queryFn: ({ signal }) => listEvents(kind, signal),
  });
  const items = useMemo(() => events.data?.items ?? [], [events.data]);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{text.title}</h1>
        <p className="text-text-muted">{text.lead}</p>
        <p className="rounded-md border border-border bg-surface-muted p-3 text-sm">
          {text.disclaimer}
        </p>
        <p className="text-sm text-text-muted">{text.noCompetitions}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="events-kind" className="text-sm font-medium">
            {text.filterKind}
          </label>
          <select
            id="events-kind"
            className="mt-ease min-h-11 rounded-control border-[1.5px] border-border bg-surface px-3.5 text-base text-text"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as EventKind | 'all');
              setSelectedId(null);
            }}
          >
            <option value="all">{text.allKinds}</option>
            {EVENT_KINDS.map((value) => (
              <option key={value} value={value}>
                {text.kinds[value]}
              </option>
            ))}
          </select>
        </div>
        <Button className="min-h-11" onClick={() => setFormOpen((open) => !open)}>
          {text.propose}
        </Button>
      </div>

      {formOpen ? (
        <section aria-labelledby="events-propose" className="grid gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
          <h2 id="events-propose" className="text-xl font-semibold">
            {text.proposeTitle}
          </h2>
          <p className="text-sm text-text-muted">{text.proposeIntro}</p>
          {status === 'loading' ? <Skeleton className="h-24" label={text.loading} /> : null}
          {status !== 'loading' && !user ? (
            <div className="flex flex-wrap items-center gap-3">
              <p>{text.loginNeeded}</p>
              <Link
                href={`/login?next=${encodeURIComponent('/events')}`}
                className="inline-flex h-11 items-center rounded-md bg-brand px-4 font-medium text-on-brand"
              >
                {text.login}
              </Link>
            </div>
          ) : null}
          {user ? <EventForm text={text} /> : null}
        </section>
      ) : null}

      <div aria-live="polite" className="grid gap-4">
        {events.isPending ? <Skeleton className="h-32" label={text.loading} /> : null}
        {events.isError ? (
          <Callout variant="critical" title={text.loadError}>
            <Button variant="secondary" onClick={() => void events.refetch()}>
              {text.retry}
            </Button>
          </Callout>
        ) : null}
        {events.isSuccess ? (
          items.length === 0 ? (
            <EmptyState title={text.empty} headingLevel={2} />
          ) : (
            <>
              <EventsMap events={items} selectedId={selectedId} label={text.mapLabel} />
              <ul aria-label={text.listLabel} className="grid gap-3">
                {items.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    text={text}
                    selected={event.id === selectedId}
                    onSelect={() => setSelectedId(event.id)}
                  />
                ))}
              </ul>
            </>
          )
        ) : null}
      </div>
    </div>
  );
}

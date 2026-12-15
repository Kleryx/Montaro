'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useCallback, useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  EVENT_KINDS,
  type EventKind,
  isHttpUrl,
  MAX,
  proposeEvent,
  toDateInput,
} from './client';
import { EventPlacePicker, type PickedPosition } from './EventsMap';
import type { EventsText } from './text';

function errorText(error: unknown, text: EventsText['form']['errors']): string {
  if (error instanceof ApiError) {
    if (error.code in text) return text[error.code] ?? text.generic ?? '';
    if (error.status === 401) return text.unauthorized ?? '';
    if (error.status === 429) return text.rate_limited ?? '';
  }
  return text.generic ?? '';
}

const FIELD =
  'mt-ease min-h-11 w-full rounded-control border-[1.5px] border-border bg-surface px-3.5 text-base text-text';

/** The form that proposes an event. It goes to an admin first: nothing is published here. */
export function EventForm({ text }: { text: EventsText }) {
  const f = text.form;
  const ids = useId();
  const today = toDateInput(new Date());
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<EventKind>('march');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState('');
  const [place, setPlace] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [position, setPosition] = useState<PickedPosition | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const send = useMutation({ mutationFn: proposeEvent });
  const onPick = useCallback((picked: PickedPosition) => setPosition(picked), []);

  const required = (value: string) => (submitted && !value.trim() ? f.required : undefined);
  const urlError = submitted && !isHttpUrl(url) ? f.badUrl : undefined;
  const datesError =
    submitted && (!startsOn || (endsOn && endsOn < startsOn)) ? f.badDates : undefined;

  const valid =
    title.trim() &&
    place.trim() &&
    organizer.trim() &&
    isHttpUrl(url) &&
    startsOn &&
    !(endsOn && endsOn < startsOn) &&
    position;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!valid || !position || send.isPending) return;
    send.mutate({
      title: title.trim(),
      kind,
      starts_on: startsOn,
      ends_on: endsOn || null,
      place_name: place.trim(),
      geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
      organizer_name: organizer.trim(),
      official_url: url.trim(),
      description: description.trim() || null,
    });
  };

  if (send.data) {
    return (
      <div className="flex flex-col gap-3">
        <div role="status" className="flex flex-col gap-1">
          <p className="font-medium">{f.sentTitle}</p>
          <p className="text-sm text-text-muted">{f.sentBody}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => {
            send.reset();
            setSubmitted(false);
            setTitle('');
            setPlace('');
            setUrl('');
            setDescription('');
            setEndsOn('');
            setPosition(null);
          }}
        >
          {f.another}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label={f.title}
        value={title}
        maxLength={MAX.title}
        onChange={(event) => setTitle(event.target.value)}
        error={required(title)}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-kind`} className="text-sm font-medium">
          {f.kind}
        </label>
        <select
          id={`${ids}-kind`}
          className={FIELD}
          value={kind}
          onChange={(event) => setKind(event.target.value as EventKind)}
        >
          {EVENT_KINDS.map((value) => (
            <option key={value} value={value}>
              {text.kinds[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          type="date"
          label={f.startsOn}
          value={startsOn}
          min={today}
          onChange={(event) => setStartsOn(event.target.value)}
          error={submitted && !startsOn ? f.required : undefined}
        />
        <Input
          type="date"
          label={f.endsOn}
          value={endsOn}
          min={startsOn || today}
          onChange={(event) => setEndsOn(event.target.value)}
          error={datesError}
        />
      </div>
      <Input
        label={f.place}
        value={place}
        maxLength={MAX.place}
        onChange={(event) => setPlace(event.target.value)}
        error={required(place)}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{f.location}</legend>
        <EventPlacePicker position={position} onPick={onPick} label={f.location} />
        <p className="text-sm text-text-muted">{f.locationHint}</p>
        <p className="text-sm" aria-live="polite">
          {position
            ? f.locationChosen(`${position.lat.toFixed(5)}, ${position.lon.toFixed(5)}`)
            : f.locationNone}
        </p>
        {submitted && !position ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {f.required}
          </p>
        ) : null}
      </fieldset>
      <Input
        label={f.organizer}
        hint={f.organizerHint}
        value={organizer}
        maxLength={MAX.organizer}
        onChange={(event) => setOrganizer(event.target.value)}
        error={required(organizer)}
      />
      <Input
        type="url"
        label={f.url}
        hint={f.urlHint}
        value={url}
        maxLength={MAX.url}
        onChange={(event) => setUrl(event.target.value)}
        error={urlError}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-desc`} className="text-sm font-medium">
          {f.description}
        </label>
        <textarea
          id={`${ids}-desc`}
          className={`${FIELD} p-3`}
          rows={4}
          maxLength={MAX.description}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <Button type="submit" className="min-h-11 self-start" disabled={send.isPending}>
        {send.isPending ? f.sending : f.submit}
      </Button>
      <div role="status">
        {send.isError ? <Callout variant="critical" title={errorText(send.error, f.errors)} /> : null}
      </div>
    </form>
  );
}

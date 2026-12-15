'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { GroupMap } from '../groups/GroupMap';
import { GroupsGate } from '../groups/GroupsGate';
import {
  cancelTour,
  confirmRequest,
  declineRequest,
  getTour,
  joinTour,
  leaveTour,
  listMessages,
  messagesKey,
  pointWeather,
  publishTour,
  reportMessage,
  reportTour,
  sendMessage,
  tourKey,
  toursKey,
  unpublishTour,
} from './client';
import { type Copy } from './copy';
import { LEVELS, type Level, MAX_MESSAGE, REASONS, type Reason, type Tour } from './schemas';
import { priceText, useLanguageName, useTourCopy } from './ToursPage';

const FIELD = 'rounded-md border border-border-strong bg-surface p-3';

function errorText(c: Copy, error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'tour_full') return c.errors.tourFull;
    if (error.code === 'tour_started') return c.errors.tourStarted;
    if (error.code === 'already_reported') return c.errors.alreadyReported;
    if (error.code === 'request_not_pending') return c.errors.requestNotPending;
    if (error.code === 'guide_verification_required') return c.errors.guideRequired;
    if (error.code === 'network_error') return c.errors.offline;
  }
  return fallback;
}

/** The calendar day in Romania, `YYYY-MM-DD`. */
export function romaniaDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(iso));
}

function Weather({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const query = useQuery({
    queryKey: ['group-tours', tour.id, 'weather'],
    queryFn: ({ signal }) => pointWeather(tour.meeting_point.lat, tour.meeting_point.lon, signal),
    retry: false,
  });
  const day = romaniaDay(tour.start_at);
  const found = query.data?.days.find((d) => d.date === day);
  const min = found?.temperature_min_c;
  const max = found?.temperature_max_c;
  return (
    <section aria-labelledby="tour-weather" className="flex flex-col gap-1">
      <h2 id="tour-weather" className="text-xl font-semibold">
        {c.detail.weather}
      </h2>
      {query.isPending ? (
        <p role="status">{c.detail.weatherLoading}</p>
      ) : min == null || max == null ? (
        <p>{c.detail.weatherUnknown}</p>
      ) : (
        <p>{c.detail.weatherRange(String(Math.round(min)), String(Math.round(max)))}</p>
      )}
    </section>
  );
}

function ReportForm({ onSend, onDone }: { onSend: (reason: Reason) => Promise<unknown>; onDone?: () => void }) {
  const c = useTourCopy();
  const [reason, setReason] = useState<Reason>('other');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [error, setError] = useState<unknown>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('sending');
    try {
      await onSend(reason);
      setState('sent');
      onDone?.();
    } catch (e) {
      setError(e);
      setState('failed');
    }
  }
  if (state === 'sent') return <p role="status">{c.detail.reportSent}</p>;
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium">
          {c.detail.reportReason}
          <select
            className={`${FIELD} ml-2`}
            value={reason}
            onChange={(e) => setReason(e.target.value as Reason)}
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {c.detail.reasons[r]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Button type="submit" variant="secondary" disabled={state === 'sending'}>
        {c.detail.reportSend}
      </Button>
      {state === 'failed' ? (
        <p role="alert">{errorText(c, error, c.errors.reportFailed)}</p>
      ) : null}
    </form>
  );
}

function Chat({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState<string | null>(null);
  const allowed = tour.joined || tour.is_organizer;
  const query = useQuery({
    queryKey: messagesKey(tour.id),
    queryFn: ({ signal }) => listMessages(tour.id, signal),
    enabled: allowed,
    refetchInterval: 10_000,
    retry: false,
  });
  const send = useMutation({
    mutationFn: () => sendMessage(tour.id, text.trim()),
    onSuccess: async () => {
      setText('');
      await queryClient.invalidateQueries({ queryKey: messagesKey(tour.id) });
    },
  });
  const closed = tour.status === 'cancelled' || tour.status === 'hidden';

  return (
    <section aria-labelledby="tour-chat" className="flex flex-col gap-3">
      <h2 id="tour-chat" className="text-xl font-semibold">
        {c.chat.title}
      </h2>
      {!allowed ? (
        <p>{c.chat.locked}</p>
      ) : (
        <>
          <p className="text-sm text-text-muted">{c.chat.only}</p>
          {query.isPending ? <p role="status">{c.chat.loading}</p> : null}
          {query.isError ? <Callout variant="critical" title={c.errors.chatFailed} /> : null}
          {query.data && query.data.items.length === 0 ? <p>{c.chat.empty}</p> : null}
          <ul className="flex flex-col gap-2" aria-live="polite">
            {[...(query.data?.items ?? [])].reverse().map((message) => (
              <li key={message.id} className="rounded-md border border-border-strong bg-surface p-3">
                <p className="text-sm text-text-muted">
                  {message.mine ? c.chat.you : message.author.display_name} ·{' '}
                  {format.dateTime(new Date(message.created_at), {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
                <p className="whitespace-pre-wrap break-words">{message.text}</p>
                {message.mine ? null : reporting === message.id ? (
                  <ReportForm
                    onSend={(reason) => reportMessage(tour.id, message.id, reason)}
                    onDone={() => undefined}
                  />
                ) : (
                  <Button variant="ghost" onClick={() => setReporting(message.id)}>
                    {c.chat.report}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {closed ? null : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (text.trim()) send.mutate();
              }}
              className="flex flex-col gap-2"
            >
              <label htmlFor="tour-message" className="font-medium">
                {c.chat.message}
              </label>
              <textarea
                id="tour-message"
                rows={3}
                maxLength={MAX_MESSAGE}
                className={FIELD}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {send.error ? (
                <p role="alert">{errorText(c, send.error, c.errors.sendFailed)}</p>
              ) : null}
              <Button type="submit" disabled={send.isPending || !text.trim()}>
                {send.isPending ? c.chat.sending : c.chat.send}
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function Detail({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [level, setLevel] = useState<Level>('beginner');
  const [reporting, setReporting] = useState(false);

  const refresh = async (updated: Tour) => {
    queryClient.setQueryData(tourKey(tour.id), updated);
    await queryClient.invalidateQueries({ queryKey: toursKey });
  };
  const languageName = useLanguageName();
  const join = useMutation({ mutationFn: () => joinTour(tour.id, level), onSuccess: refresh });
  const decide = useMutation({
    mutationFn: ({ userId, accept }: { userId: string; accept: boolean }) =>
      accept ? confirmRequest(tour.id, userId) : declineRequest(tour.id, userId),
    onSuccess: refresh,
  });
  const leave = useMutation({ mutationFn: () => leaveTour(tour.id), onSuccess: refresh });
  const publish = useMutation({ mutationFn: () => publishTour(tour.id), onSuccess: refresh });
  const unpublish = useMutation({ mutationFn: () => unpublishTour(tour.id), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: () => cancelTour(tour.id), onSuccess: refresh });
  const failed = [join, leave, publish, unpublish, cancel, decide].find((m) => m.error)?.error;

  const cost = priceText(c, tour.cost);
  const open = tour.status === 'published' && tour.seats_left > 0;

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-5">
      <Link href="/tours" className="underline">
        {c.title}
      </Link>
      <h1 className="text-3xl font-bold">{tour.title}</h1>
      <p className="text-sm text-text-muted">{c.status[tour.status]}</p>
      <dl className="grid gap-2 sm:grid-cols-[max-content_1fr] sm:gap-x-4">
        <dt className="font-medium">{c.detail.organizer}</dt>
        <dd>
          {tour.organizer.display_name}
          {tour.guide_verified_at ? (
            <>
              {' · '}
              {c.detail.verified(
                format.dateTime(new Date(tour.guide_verified_at), { dateStyle: 'medium' }),
              )}
              {' · '}
              <Link href={`/guides/${tour.organizer.id}`} className="underline">
                {c.detail.guideProfile}
              </Link>
            </>
          ) : (
            ` · ${c.detail.notVerified}`
          )}
        </dd>
        <dt className="font-medium">{c.detail.when}</dt>
        <dd>
          {format.dateTime(new Date(tour.start_at), { dateStyle: 'full', timeStyle: 'short' })}
        </dd>
        <dt className="font-medium">{c.detail.trail}</dt>
        <dd>
          {tour.trail
            ? tour.trail.name
            : tour.plan
              ? `${c.detail.plan}: ${tour.plan.name}`
              : c.detail.trailUnknown}
        </dd>
        <dt className="font-medium">{c.detail.where}</dt>
        <dd>{tour.meeting_point.label || `${tour.meeting_point.lat}, ${tour.meeting_point.lon}`}</dd>
        <dt className="font-medium">{c.difficultyNote}</dt>
        <dd>{c.difficulty[tour.difficulty]}</dd>
        <dt className="font-medium">{c.detail.requiredLevel}</dt>
        <dd>{tour.required_level ? c.levels[tour.required_level] : c.detail.levelUnknown}</dd>
        <dt className="font-medium">{c.detail.language}</dt>
        <dd>{tour.language ? languageName(tour.language) : c.detail.levelUnknown}</dd>
        <dt className="font-medium">{c.detail.price}</dt>
        <dd>
          {cost}
          <span className="block text-sm text-text-muted">{c.detail.priceNote}</span>
        </dd>
        <dt className="font-medium">{c.detail.included}</dt>
        <dd className="whitespace-pre-wrap">{tour.included || c.detail.includedUnknown}</dd>
        <dt className="font-medium">{c.detail.gear}</dt>
        <dd className="whitespace-pre-wrap">{tour.gear || c.detail.gearUnknown}</dd>
        <dt className="font-medium">{c.title}</dt>
        <dd>
          {c.detail.seats(tour.participant_count, tour.capacity)} · {c.detail.free(tour.seats_left)}
        </dd>
      </dl>
      {tour.description ? <p className="whitespace-pre-wrap">{tour.description}</p> : null}

      <GroupMap
        data={{ line: null, meetingPoint: tour.meeting_point, checkpoints: [] }}
        className="h-64"
      />
      <Weather tour={tour} />

      <Callout variant="info" title={c.detail.safetyTitle}>
        {c.detail.safety} {c.noPayment} {c.detail.privacy}
      </Callout>

      {failed ? (
        <Callout variant="critical" title={errorText(c, failed, c.errors.actionFailed)} />
      ) : null}

      {tour.is_organizer ? (
        <section aria-labelledby="tour-organizer" className="flex flex-col gap-3">
          <h2 id="tour-organizer" className="text-xl font-semibold">
            {c.detail.organizerYou}
          </h2>
          <div className="flex flex-wrap gap-2">
            {tour.status === 'draft' ? (
              <Button onClick={() => publish.mutate()} disabled={publish.isPending}>
                {c.detail.publish}
              </Button>
            ) : null}
            {tour.status === 'published' && tour.participant_count === 0 && !tour.pending_count ? (
              <Button variant="secondary" onClick={() => unpublish.mutate()}>
                {c.detail.unpublish}
              </Button>
            ) : null}
            {tour.status === 'draft' || tour.status === 'published' ? (
              <Button variant="secondary" onClick={() => cancel.mutate()}>
                {c.detail.cancel}
              </Button>
            ) : null}
          </div>
          <h3 className="text-lg font-semibold">{c.detail.requests}</h3>
          {tour.participants && tour.participants.length > 0 ? (
            <>
              <p>
                {c.detail.levelsSummary} ({c.detail.participants}):{' '}
                {LEVELS.map((l) => `${c.levels[l]} ${tour.levels?.[l] ?? 0}`).join(', ')}
              </p>
              <ul className="flex flex-col gap-2">
                {tour.participants.map((p) => (
                  <li key={p.user_id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {p.display_name} · {c.levels[p.level]} · {c.detail.seatStatus[p.status]}
                    </span>
                    {p.status === 'pending' && tour.status === 'published' ? (
                      <>
                        <Button
                          onClick={() => decide.mutate({ userId: p.user_id, accept: true })}
                          disabled={decide.isPending}
                        >
                          {c.detail.confirm}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => decide.mutate({ userId: p.user_id, accept: false })}
                          disabled={decide.isPending}
                        >
                          {c.detail.decline}
                        </Button>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{c.detail.noRequests}</p>
          )}
        </section>
      ) : tour.my_status ? (
        <section className="flex flex-col gap-2">
          <p role="status">
            {tour.my_status === 'confirmed'
              ? c.detail.joined(tour.my_level ? c.levels[tour.my_level] : '')
              : tour.my_status === 'pending'
                ? c.detail.pending(tour.my_level ? c.levels[tour.my_level] : '')
                : c.detail.declined}
          </p>
          <div>
            <Button variant="secondary" onClick={() => leave.mutate()} disabled={leave.isPending}>
              {tour.my_status === 'confirmed' ? c.detail.giveUp : c.detail.leave}
            </Button>
          </div>
        </section>
      ) : open ? (
        <section className="flex flex-col gap-2">
          <label htmlFor="tour-level" className="font-medium">
            {c.detail.yourLevel}
          </label>
          <select
            id="tour-level"
            className={FIELD}
            value={level}
            onChange={(e) => setLevel(e.target.value as Level)}
          >
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {c.levels[l]}
              </option>
            ))}
          </select>
          <div>
            <Button onClick={() => join.mutate()} disabled={join.isPending}>
              {join.isPending ? c.detail.joining : c.detail.join}
            </Button>
          </div>
        </section>
      ) : tour.status === 'published' ? (
        <p role="status">{c.full}</p>
      ) : null}

      <Chat tour={tour} />

      {tour.is_organizer ? null : reporting ? (
        <ReportForm onSend={(reason) => reportTour(tour.id, reason)} />
      ) : (
        <div>
          <Button variant="ghost" onClick={() => setReporting(true)}>
            {c.detail.report}
          </Button>
        </div>
      )}
    </article>
  );
}

function Loaded({ id }: { id: string }) {
  const c = useTourCopy();
  const query = useQuery({
    queryKey: tourKey(id),
    queryFn: ({ signal }) => getTour(id, signal),
    retry: false,
  });
  if (query.isPending) return <p role="status">{c.loading}</p>;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return <Callout variant="critical" title={missing ? c.errors.notFound : c.errors.loadFailed} />;
  }
  return <Detail tour={query.data} />;
}

/** `/tours/[id]`: a guided tour with its seats, requests, weather, chat and reports. */
export function TourDetail({ id }: { id: string }) {
  return <GroupsGate next={`/tours/${id}`}>{() => <Loaded id={id} />}</GroupsGate>;
}

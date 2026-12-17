'use client';

import { Button, Callout, RadioGroup } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { useState } from 'react';

import { Avatar } from '@/features/community/shared';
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
  publishTour,
  sendMessage,
  tourKey,
  toursKey,
  unpublishTour,
} from './client';
import { type Copy } from './copy';
import { LEVELS, type Level, MAX_MESSAGE, type Tour } from './schemas';
import { DifficultyBars, SeatsMeter, StatusBadge, useDaysUntil } from './TourBits';
import { priceText, useLanguageName, useTourCopy } from './ToursPage';
import { AscentIcon, RouteIcon } from '@/features/explore/TrailCard';
import { TourWeather } from './TourWeather';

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
function Chat({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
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

/** The longest part of the trail, for the map of the tour. */
function trailLine(tour: Tour): number[][] | null {
  const parts = tour.trail?.line ?? [];
  if (!parts.length) return null;
  return parts.reduce((a, b) => (b.length > a.length ? b : a));
}

function Detail({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [level, setLevel] = useState<Level>('beginner');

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
  const daysUntil = useDaysUntil();
  const open = tour.status === 'published' && tour.seats_left > 0;

  return (
    <article className="mx-auto flex max-w-page flex-col gap-5">
      <Link href="/tours" className="underline">
        {c.title}
      </Link>
      <header className="relative flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
        <StatusBadge c={c} tour={tour} className="absolute top-4 right-4" />
        <h1 className="pr-36 text-3xl font-bold">{tour.title}</h1>
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            {format.dateTime(new Date(tour.start_at), { dateStyle: 'full', timeStyle: 'short' })}
          </span>
          <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-sm font-semibold text-brand">
            {daysUntil(tour.start_at)}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <DifficultyBars c={c} difficulty={tour.difficulty} />
          <span className="rounded-full bg-text px-3 py-1 text-base font-bold text-surface tabular-nums">
            {cost}
            {tour.cost && tour.cost.amount > 0 ? (
              <span className="ml-1 text-xs font-medium opacity-80">{c.perPerson}</span>
            ) : null}
          </span>
        </div>
        <p className="-mt-2 text-sm text-text-muted">{c.detail.priceNote}</p>
        <SeatsMeter c={c} tour={tour} />
        {open && !tour.is_organizer && !tour.my_status ? (
          <div className="flex flex-col items-start gap-3 border-t border-border pt-4">
            <RadioGroup
              label={c.detail.yourLevel}
              value={level}
              onValueChange={(next) => setLevel(next as Level)}
              options={LEVELS.map((l) => ({ value: l, label: c.levels[l] }))}
            />
            <Button size="lg" onClick={() => join.mutate()} disabled={join.isPending}>
              {join.isPending ? c.detail.joining : c.detail.join}
            </Button>
          </div>
        ) : !tour.is_organizer && tour.my_status ? (
          <div className="flex flex-col items-start gap-3 border-t border-border pt-4">
            <p role="status">
              {tour.my_status === 'confirmed'
                ? c.detail.joined(tour.my_level ? c.levels[tour.my_level] : '')
                : tour.my_status === 'pending'
                  ? c.detail.pending(tour.my_level ? c.levels[tour.my_level] : '')
                  : c.detail.declined}
            </p>
            <Button variant="secondary" onClick={() => leave.mutate()} disabled={leave.isPending}>
              {tour.my_status === 'confirmed' ? c.detail.giveUp : c.detail.leave}
            </Button>
          </div>
        ) : null}
      </header>
      <section
        aria-label={c.detail.organizer}
        className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-5"
      >
        <Avatar author={tour.organizer} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold">{tour.organizer.display_name}</p>
          <p className="text-sm text-text-muted">
            {tour.guide_verified_at
              ? `✓ ${c.detail.verified(
                  format.dateTime(new Date(tour.guide_verified_at), { dateStyle: 'medium' }),
                )}`
              : c.detail.notVerified}
          </p>
        </div>
        {tour.guide_verified_at ? (
          <Button asChild variant="secondary" className="shrink-0">
            <Link href={`/guides/${tour.organizer.id}`}>{c.detail.guideProfile}</Link>
          </Button>
        ) : null}
      </section>

      <dl className="grid gap-2 sm:grid-cols-[max-content_1fr] sm:gap-x-4">
        <dt className="font-medium">{c.detail.trail}</dt>
        <dd>
          {tour.trail
            ? tour.trail.name
            : tour.plan
              ? `${c.detail.plan}: ${tour.plan.name}`
              : c.detail.trailUnknown}
        </dd>
        {tour.trail?.length_m != null ? (
          <>
            <dt className="font-medium">{c.detail.distance}</dt>
            <dd className="inline-flex items-center gap-1.5 tabular-nums [&_svg]:size-4">
              <RouteIcon />
              {format.number(tour.trail.length_m / 1000, { maximumFractionDigits: 1 })} km
            </dd>
          </>
        ) : null}
        {tour.trail?.ascent_m != null ? (
          <>
            <dt className="font-medium">{c.detail.ascent}</dt>
            <dd className="inline-flex items-center gap-1.5 tabular-nums [&_svg]:size-4">
              <AscentIcon />
              {format.number(Math.round(tour.trail.ascent_m))} m
            </dd>
          </>
        ) : null}
        <dt className="font-medium">{c.detail.where}</dt>
        <dd>{tour.meeting_point.label || `${tour.meeting_point.lat}, ${tour.meeting_point.lon}`}</dd>
        <dt className="font-medium">{c.detail.requiredLevel}</dt>
        <dd>{tour.required_level ? c.levels[tour.required_level] : c.detail.levelUnknown}</dd>
        <dt className="font-medium">{c.detail.language}</dt>
        <dd>{tour.language ? languageName(tour.language) : c.detail.levelUnknown}</dd>
        <dt className="font-medium">{c.detail.included}</dt>
        <dd className="whitespace-pre-wrap">{tour.included || c.detail.includedUnknown}</dd>
        <dt className="font-medium">{c.detail.gear}</dt>
        <dd className="whitespace-pre-wrap">{tour.gear || c.detail.gearUnknown}</dd>
      </dl>
      {tour.description ? <p className="whitespace-pre-wrap">{tour.description}</p> : null}

      <GroupMap
        data={{ line: trailLine(tour), meetingPoint: tour.meeting_point, checkpoints: [] }}
        terrain
        className="h-[28rem]"
      />
      <TourWeather tour={tour} />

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
      ) : tour.status === 'published' && !open && !tour.my_status ? (
        <p role="status">{c.full}</p>
      ) : null}

      <Chat tour={tour} />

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

/** `/tours/[id]`: a guided tour with its seats, requests, weather and chat. */
export function TourDetail({ id }: { id: string }) {
  return <GroupsGate next={`/tours/${id}`}>{() => <Loaded id={id} />}</GroupsGate>;
}

'use client';

import { Badge, Button, Callout, Checkbox } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { RulesGate } from '../safety/RulesGate';

import {
  deleteTour,
  errorKey,
  fetchTour,
  patchTour,
  requestJoin,
  tourKey,
  toursKey,
  withdrawRequest,
} from './api';
import { Journal } from './Journal';
import { RequestsList } from './RequestsList';
import { MAX_REQUEST_MESSAGE, type Tour } from './schemas';
import { SpotDots } from './TourCard';

function JoinBox({ tour, onChanged }: { tour: Tour; onChanged: (tour: Tour) => void }) {
  const t = useTranslations('community-partners');
  const id = useId();
  const [message, setMessage] = useState('');
  const [understood, setUnderstood] = useState(false);
  const join = useMutation({ mutationFn: () => requestJoin(tour.id, message.trim()), onSuccess: onChanged });
  const leave = useMutation({ mutationFn: () => withdrawRequest(tour.id), onSuccess: onChanged });
  const status = tour.my_request?.status;
  const active = status === 'pending' || status === 'accepted';

  if (active) {
    return (
      <div className="flex flex-col gap-2">
        <Callout variant={status === 'accepted' ? 'success' : 'info'} title={t(`mine.${status}`)} />
        {leave.isError ? (
          <Callout variant="critical" title={t('mine.leaveFailed')}>
            {t(`errors.${errorKey(leave.error)}`)}
          </Callout>
        ) : null}
        <Button
          variant="secondary"
          className="self-start"
          disabled={leave.isPending}
          onClick={() => leave.mutate()}
        >
          {status === 'accepted' ? t('mine.leave') : t('mine.withdraw')}
        </Button>
      </div>
    );
  }
  if (status === 'declined') return <Callout variant="info" title={t('mine.declined')} />;
  if (tour.closed_to_requests) return <p className="text-sm text-text-muted">{t('mine.closed')}</p>;

  return (
    <RulesGate>
      {(request) => (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (understood && !join.isPending) request(() => join.mutate());
          }}
        >
          <Callout variant="info" title={t('warning.title')}>
            {t('warning.text')}
          </Callout>
          <label htmlFor={`${id}-msg`} className="text-sm font-medium">
            {t('join.message')}
          </label>
          <textarea
            id={`${id}-msg`}
            rows={3}
            maxLength={MAX_REQUEST_MESSAGE}
            value={message}
            disabled={join.isPending}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t('join.messagePlaceholder')}
            className="mt-ease w-full rounded-xl border-[1.5px] border-border-strong bg-surface p-3 text-base text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
          />
          <Checkbox
            label={t('join.understood')}
            checked={understood}
            onCheckedChange={(value) => setUnderstood(value === true)}
          />
          {join.isError ? (
            <Callout variant="critical" title={t('join.failed')}>
              {t(`errors.${errorKey(join.error)}`)}
            </Callout>
          ) : null}
          <Button type="submit" className="self-start" disabled={!understood || join.isPending}>
            {join.isPending ? t('join.sending') : t('join.submit')}
          </Button>
        </form>
      )}
    </RulesGate>
  );
}

function AuthorBox({ tour, onChanged, onDeleted }: { tour: Tour; onChanged: (t: Tour) => void; onDeleted: () => void }) {
  const t = useTranslations('community-partners');
  const patch = useMutation({
    mutationFn: (body: Parameters<typeof patchTour>[1]) => patchTour(tour.id, body),
    onSuccess: onChanged,
  });
  const remove = useMutation({ mutationFn: () => deleteTour(tour.id), onSuccess: onDeleted });
  const error = patch.error ?? remove.error;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{t('author.title')}</h3>
      <Checkbox
        label={t('author.journal')}
        checked={tour.journal_enabled}
        disabled={patch.isPending || tour.status === 'cancelled'}
        onCheckedChange={(value) => patch.mutate({ journal_enabled: value === true })}
      />
      <p className="text-xs text-text-muted">{t('author.journalHint')}</p>
      <div className="flex flex-wrap gap-2">
        {tour.status === 'open' ? (
          <Button variant="secondary" disabled={patch.isPending} onClick={() => patch.mutate({ status: 'closed' })}>
            {t('author.close')}
          </Button>
        ) : null}
        {tour.status === 'closed' ? (
          <Button variant="secondary" disabled={patch.isPending} onClick={() => patch.mutate({ status: 'open' })}>
            {t('author.reopen')}
          </Button>
        ) : null}
        {tour.status !== 'cancelled' ? (
          <Button variant="secondary" disabled={patch.isPending} onClick={() => patch.mutate({ status: 'cancelled' })}>
            {t('author.cancel')}
          </Button>
        ) : null}
        <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>
          {t('author.delete')}
        </Button>
      </div>
      {error ? (
        <Callout variant="critical" title={t('author.failed')}>
          {t(`errors.${errorKey(error)}`)}
        </Callout>
      ) : null}
    </section>
  );
}

/** A tour: details, who goes, the meeting place for those accepted, requests, and the shared journal. */
export function TourDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const t = useTranslations('community-partners');
  const format = useFormatter();
  const client = useQueryClient();
  const query = useQuery({ queryKey: tourKey(id), queryFn: ({ signal }) => fetchTour(id, signal) });

  function changed(next: Tour) {
    client.setQueryData(tourKey(id), next);
    void client.invalidateQueries({ queryKey: toursKey });
  }

  if (query.isPending) return <p role="status">{t('loading')}</p>;
  if (query.isError) {
    return (
      <Callout variant="critical" title={t('detail.failed')}>
        {t(`errors.${errorKey(query.error)}`)}
      </Callout>
    );
  }
  const tour = query.data;
  const day = new Date(`${tour.day}T00:00:00Z`);
  return (
    <div className="community-rise flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Badge>{t(`level.${tour.level}`)}</Badge>
          <Badge tone={tour.status === 'open' ? 'brand' : 'neutral'}>{t(`status.${tour.status}`)}</Badge>
        </div>
        <h2 className="text-xl font-bold">{tour.trail.name ?? t('unknown')}</h2>
        <p>
          <time dateTime={tour.day}>{format.dateTime(day, { dateStyle: 'full', timeZone: 'UTC' })}</time>
          {' · '}
          {t('spotsLeft', { left: tour.spots_left, total: tour.spots })}
        </p>
        <SpotDots left={tour.spots_left} total={tour.spots} />
        <p className="text-sm text-text-muted">
          {t('by', { name: tour.author.display_name || t('unknown') })}
        </p>
        {tour.text ? <p className="whitespace-pre-line">{tour.text}</p> : null}
      </header>

      <section className="flex flex-col gap-1 rounded-card border border-border bg-surface-muted p-4">
        <h3 className="text-lg font-semibold">{t('meeting.title')}</h3>
        {tour.meeting_place !== null ? (
          <p>{tour.meeting_place}</p>
        ) : tour.meeting_place_set ? (
          <p className="text-sm text-text-muted">{t('meeting.hidden')}</p>
        ) : (
          <p className="text-sm text-text-muted">{t('meeting.unknown')}</p>
        )}
      </section>

      {tour.participants ? (
        <section className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">{t('participants.title')}</h3>
          <ul className="flex flex-wrap gap-2">
            {tour.participants.map((p) => (
              <li key={p.user.id} className="list-none">
                <Badge>
                  {p.user.display_name || t('unknown')}
                  {p.is_author ? ` · ${t('participants.author')}` : ''}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tour.is_author ? (
        <>
          <AuthorBox tour={tour} onChanged={changed} onDeleted={onDeleted} />
          <RequestsList tourId={tour.id} />
        </>
      ) : (
        <JoinBox tour={tour} onChanged={changed} />
      )}

      {tour.is_participant ? <Journal tour={tour} /> : null}

      <p className="text-xs text-text-muted">{t('warning.footer')}</p>
    </div>
  );
}

'use client';

import { Badge, Callout, Checkbox } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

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
import { LEVEL_ICONS, SpotDots } from './TourCard';
import { Avatar } from '../shared';
import { Button, ConfirmDialog, Detail, fieldClass, Icon, SectionTitle } from '../ui';

function JoinBox({ tour, onChanged }: { tour: Tour; onChanged: (tour: Tour) => void }) {
  const t = useTranslations('community-partners');
  const id = useId();
  const [message, setMessage] = useState('');
  const [understood, setUnderstood] = useState(false);
  const join = useMutation({
    mutationFn: () => requestJoin(tour.id, message.trim()),
    onSuccess: onChanged,
  });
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
          icon={<Icon name="exit" className="size-[18px]" />}
          variant="secondary"
          className="self-start"
          loading={leave.isPending}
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
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (understood && !join.isPending) join.mutate();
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
        className={fieldClass}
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
      <Button
        type="submit"
        className="self-end"
        loading={join.isPending}
        disabled={!understood}
        icon={<Icon name="send" className="size-[18px]" />}
      >
        {join.isPending ? t('join.sending') : t('join.submit')}
      </Button>
    </form>
  );
}

function AuthorBox({
  tour,
  onChanged,
  onDeleted,
}: {
  tour: Tour;
  onChanged: (t: Tour) => void;
  onDeleted: () => void;
}) {
  const t = useTranslations('community-partners');
  const patch = useMutation({
    mutationFn: (body: Parameters<typeof patchTour>[1]) => patchTour(tour.id, body),
    onSuccess: onChanged,
  });
  const remove = useMutation({ mutationFn: () => deleteTour(tour.id), onSuccess: onDeleted });
  const [confirming, setConfirming] = useState<'cancel' | 'delete' | null>(null);
  // A failed cancel or delete is shown in its own window.
  const error = confirming ? null : patch.error;
  return (
    <section className="community-inset flex flex-col gap-3 p-4">
      <SectionTitle level={3} icon="edit" tone="tour">
        {t('author.title')}
      </SectionTitle>
      <Checkbox
        label={t('author.journal')}
        checked={tour.journal_enabled}
        disabled={patch.isPending || tour.status === 'cancelled'}
        onCheckedChange={(value) => patch.mutate({ journal_enabled: value === true })}
      />
      <p className="text-xs text-text-muted">{t('author.journalHint')}</p>
      <div className="flex flex-wrap gap-2">
        {tour.status === 'open' ? (
          <Button
            icon={<Icon name="lock" className="size-[18px]" />}
            variant="secondary"
            disabled={patch.isPending}
            onClick={() => patch.mutate({ status: 'closed' })}
          >
            {t('author.close')}
          </Button>
        ) : null}
        {tour.status === 'closed' ? (
          <Button
            icon={<Icon name="unlock" className="size-[18px]" />}
            variant="secondary"
            disabled={patch.isPending}
            onClick={() => patch.mutate({ status: 'open' })}
          >
            {t('author.reopen')}
          </Button>
        ) : null}
        {tour.status !== 'cancelled' ? (
          <Button
            icon={<Icon name="close" className="size-[18px]" />}
            variant="ghost"
            disabled={patch.isPending}
            onClick={() => {
              patch.reset();
              setConfirming('cancel');
            }}
          >
            {t('author.cancel')}
          </Button>
        ) : null}
        <Button
          icon={<Icon name="trash" className="size-[18px]" />}
          variant="dangerSoft"
          onClick={() => {
            remove.reset();
            setConfirming('delete');
          }}
        >
          {t('author.delete')}
        </Button>
      </div>
      {error ? (
        <Callout variant="critical" title={t('author.failed')}>
          {t(`errors.${errorKey(error)}`)}
        </Callout>
      ) : null}
      <ConfirmDialog
        open={confirming === 'cancel'}
        onOpenChange={(open) => setConfirming(open ? 'cancel' : null)}
        title={t('author.cancelConfirm.title')}
        text={t('author.cancelConfirm.text')}
        confirm={t('author.cancel')}
        icon="close"
        cancel={t('author.keep')}
        pending={patch.isPending}
        error={patch.error ? t(`errors.${errorKey(patch.error)}`) : null}
        onConfirm={() =>
          patch.mutate({ status: 'cancelled' }, { onSuccess: () => setConfirming(null) })
        }
      />
      <ConfirmDialog
        open={confirming === 'delete'}
        onOpenChange={(open) => setConfirming(open ? 'delete' : null)}
        title={t('author.deleteConfirm.title')}
        text={t('author.deleteConfirm.text')}
        confirm={t('author.delete')}
        cancel={t('author.keep')}
        pending={remove.isPending}
        error={remove.error ? t(`errors.${errorKey(remove.error)}`) : null}
        onConfirm={() => remove.mutate()}
      />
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
          <Badge className="gap-1">
            <Icon name={LEVEL_ICONS[tour.level]} className="size-3.5" />
            {t(`level.${tour.level}`)}
          </Badge>
          <Badge tone={tour.status === 'open' ? 'accent' : 'neutral'} className="gap-1">
            <Icon
              name={tour.status === 'open' ? 'check' : tour.status === 'closed' ? 'lock' : 'close'}
              className="size-3.5"
            />
            {t(`status.${tour.status}`)}
          </Badge>
        </div>
        <h2 className="text-xl font-bold">{tour.trail.name ?? t('unknown')}</h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <Detail icon="calendar">
            <time dateTime={tour.day}>
              {format.dateTime(day, { dateStyle: 'full', timeZone: 'UTC' })}
            </time>
          </Detail>
          <Detail icon="people">
            {t('spotsLeft', { left: tour.spots_left, total: tour.spots })}
          </Detail>
        </p>
        <SpotDots left={tour.spots_left} total={tour.spots} />
        <p className="text-sm text-text-muted">
          <Detail icon="user">{t('by', { name: tour.author.display_name || t('unknown') })}</Detail>
        </p>
        {tour.text ? <p className="whitespace-pre-line">{tour.text}</p> : null}
      </header>

      <section className="flex flex-col gap-2 community-inset p-4">
        <SectionTitle level={3} icon="pin" tone="trail">
          {t('meeting.title')}
        </SectionTitle>
        {tour.meeting_place !== null ? (
          <p>{tour.meeting_place}</p>
        ) : tour.meeting_place_set ? (
          <p className="text-sm text-text-muted">
            <Detail icon="lock">{t('meeting.hidden')}</Detail>
          </p>
        ) : (
          <p className="text-sm text-text-muted">{t('meeting.unknown')}</p>
        )}
      </section>

      {tour.participants ? (
        <section className="flex flex-col gap-2">
          <SectionTitle level={3} icon="people" tone="people">
            {t('participants.title')}
          </SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {tour.participants.map((p) => (
              <li key={p.user.id} className="list-none">
                <span className="inline-flex items-center gap-2 rounded-full bg-surface-muted py-1 pr-3.5 pl-1 text-sm font-semibold">
                  <Avatar author={p.user} size={28} />
                  {p.user.display_name || t('unknown')}
                  {p.is_author ? (
                    <span className="font-normal text-text-muted">{t('participants.author')}</span>
                  ) : null}
                </span>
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

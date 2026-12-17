'use client';

import { Button, Callout, Dialog, Input, Skeleton, StatTile } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useState } from 'react';

import {
  type Activity,
  type ActivityPatch,
  activityKey,
  deleteActivity,
  fetchActivity,
  MAX_NAME,
  MAX_NOTES,
  updateActivity,
  type Visibility,
} from '@/features/activities/api';
import { joined, useDistance, useDuration, useElevation } from '@/features/activities/format';
import { ShareActivity } from '@/features/community/share/ShareActivity';
import { JournalButton } from '@/features/activity-journal/JournalButton';
import { ElevationProfile } from '@/features/elevation-profile';
import { RecordsSection } from '@/features/personal-records/RecordsSection';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { ActivityMap } from './ActivityMap';
import { TrailPhotos } from './TrailPhotos';
import { VisibilityControl } from './VisibilityControl';

function Stats({ activity }: { activity: Activity }) {
  const t = useTranslations('activities');
  const distance = useDistance();
  const duration = useDuration();
  const elevation = useElevation();
  const unknown = t('unknown');
  const d = activity.distance_m === null ? null : distance(activity.distance_m);
  const heights = (
    [
      ['ascent', activity.ascent_m],
      ['descent', activity.descent_m],
      ['maxEle', activity.max_ele_m],
    ] as const
  ).map(([key, value]) => {
    const m = value === null ? null : elevation(value);
    return (
      <StatTile
        key={key}
        label={t(`stats.${key}`)}
        value={m?.value ?? null}
        unit={m?.unit}
        unknownLabel={unknown}
      />
    );
  });
  return (
    <section aria-labelledby="activity-stats" className="flex flex-col gap-2">
      <h2 id="activity-stats" className="text-xl font-semibold">
        {t('stats.title')}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="activity-stats">
        <StatTile
          label={t('stats.distance')}
          value={d?.value ?? null}
          unit={d?.unit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.movingTime')}
          value={activity.moving_time_s === null ? null : duration(activity.moving_time_s)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.elapsedTime')}
          value={activity.elapsed_time_s === null ? null : duration(activity.elapsed_time_s)}
          unknownLabel={unknown}
        />
        {heights}
      </div>
    </section>
  );
}

function Profile({ activity }: { activity: Activity }) {
  const t = useTranslations('activities');
  const [cursor, setCursor] = useState<number | null>(null);
  const { distances_m, elevations_m } = activity.profile;
  const usable = distances_m.length >= 2 && elevations_m.some((value) => value !== null);
  return (
    <section aria-labelledby="activity-profile" className="flex flex-col gap-2">
      <h2 id="activity-profile" className="text-xl font-semibold">
        {t('profile.title')}
      </h2>
      {usable ? (
        <>
          <ElevationProfile
            distances={distances_m}
            elevations={elevations_m}
            parts={[{ start_index: 0, end_index: distances_m.length - 1 }]}
            steepest={[]}
            cursor={cursor}
            onCursorChange={setCursor}
          />
          <p className="text-sm text-text-muted">
            {t(`profile.source.${activity.elevation_source}`)}
          </p>
        </>
      ) : (
        <p>{t('profile.missing')}</p>
      )}
    </section>
  );
}

function Splits({ activity }: { activity: Activity }) {
  const t = useTranslations('activities');
  const duration = useDuration();
  const elevation = useElevation();
  const unknown = t('unknown');
  return (
    <section aria-labelledby="activity-splits" className="flex flex-col gap-2">
      <h2 id="activity-splits" className="text-xl font-semibold">
        {t('splits.title')}
      </h2>
      {activity.splits.length === 0 ? (
        <p>{t('splits.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{t('splits.title')}</caption>
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="py-2 pr-4">
                  {t('splits.km')}
                </th>
                <th scope="col" className="py-2 pr-4">
                  {t('splits.duration')}
                </th>
                <th scope="col" className="py-2">
                  {t('splits.ascent')}
                </th>
              </tr>
            </thead>
            <tbody>
              {activity.splits.map((split) => (
                <tr key={split.km} className="border-b border-border">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    {split.km}
                  </th>
                  <td className="py-2 pr-4">
                    {split.duration_s === null ? unknown : duration(split.duration_s)}
                  </td>
                  <td className="py-2">
                    {split.ascent_m === null ? unknown : joined(elevation(split.ascent_m))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EditForm({
  activity,
  save,
}: {
  activity: Activity;
  save: { pending: boolean; error: unknown; saved: boolean; run: (patch: ActivityPatch) => void };
}) {
  const t = useTranslations('activities');
  const notesId = useId();
  const [name, setName] = useState(activity.name);
  const [notes, setNotes] = useState(activity.notes ?? '');
  const trimmed = name.trim();
  const nameError = trimmed.length === 0 ? t('edit.nameRequired') : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (nameError) return;
    save.run({ name: trimmed, notes });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-labelledby="activity-edit">
      <h2 id="activity-edit" className="text-xl font-semibold">
        {t('edit.title')}
      </h2>
      <Input
        label={t('edit.name')}
        value={name}
        maxLength={MAX_NAME}
        onChange={(event) => setName(event.target.value)}
        error={nameError}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={notesId} className="text-sm font-medium">
          {t('edit.notes')}
        </label>
        <textarea
          id={notesId}
          value={notes}
          maxLength={MAX_NOTES}
          rows={4}
          onChange={(event) => setNotes(event.target.value)}
          className="rounded-md border border-border-strong bg-surface p-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span className="text-sm text-text-muted">
          {t('edit.notesCount', { count: notes.length, max: MAX_NOTES })}
        </span>
      </div>
      <Button type="submit" className="self-start" disabled={save.pending || Boolean(nameError)}>
        {save.pending ? t('edit.saving') : t('edit.save')}
      </Button>
      <div aria-live="polite">
        {save.saved ? <p>{t('edit.saved')}</p> : null}
        {save.error ? <Callout variant="critical" title={t('edit.failed')} /> : null}
      </div>
    </form>
  );
}

function DeleteActivity({ activity }: { activity: Activity }) {
  const t = useTranslations('activities');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => deleteActivity(activity.id),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: activityKey(activity.id) });
      void queryClient.invalidateQueries({ queryKey: ['activities', 'list'] });
      router.replace('/activities');
    },
  });
  return (
    <section aria-labelledby="activity-delete" className="flex flex-col gap-2">
      <h2 id="activity-delete" className="text-xl font-semibold">
        {t('delete.title')}
      </h2>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('delete.confirmTitle', { name: activity.name })}
        description={t('delete.confirmDescription')}
        closeLabel={t('delete.close')}
        trigger={
          <Button variant="danger" className="self-start">
            {t('delete.button')}
          </Button>
        }
      >
        <div className="mt-4 flex flex-col gap-3">
          {mutation.isError ? <Callout variant="critical" title={t('delete.failed')} /> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('delete.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? t('delete.deleting') : t('delete.confirm')}
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}

/** The details of one of the user's own activities. */
export function ActivityDetail({ activity }: { activity: Activity }) {
  const t = useTranslations('activities');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [savedOnce, setSavedOnce] = useState(false);

  const edit = useMutation({
    mutationFn: (patch: ActivityPatch) => updateActivity(activity.id, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(activityKey(activity.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['activities', 'list'] });
    },
  });
  const visibility = useMutation({
    mutationFn: (value: Visibility) => updateActivity(activity.id, { visibility: value }),
    onSuccess: (updated) => {
      queryClient.setQueryData(activityKey(activity.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['activities', 'list'] });
    },
  });

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <Link href="/activities" className="self-start underline">
          {t('detail.back')}
        </Link>
        <h1 className="text-2xl font-semibold">{activity.name}</h1>
        <p className="text-text-muted">
          {t(`types.${activity.type}`)} ·{' '}
          {format.dateTime(new Date(activity.started_at), {
            dateStyle: 'long',
            timeStyle: 'short',
          })}{' '}
          ·{' '}
          {t.has(`sources.${activity.source}`) ? t(`sources.${activity.source}`) : activity.source}
        </p>
        {activity.trail ? (
          <p>
            {t('detail.trail')}{' '}
            <Link href={`/trails/${activity.trail.slug}`} className="underline">
              {activity.trail.name}
            </Link>
          </p>
        ) : null}
        <JournalButton activityId={activity.id} />
        <ShareActivity
          activity={{ id: activity.id, name: activity.name, source: activity.source }}
        />
      </div>
      <ActivityMap geometry={activity.geometry} />
      <Stats activity={activity} />
      <Profile activity={activity} />
      <Splits activity={activity} />
      <RecordsSection activityId={activity.id} />
      {activity.trail ? <TrailPhotos trail={activity.trail} /> : null}
      <EditForm
        key={activity.id}
        activity={activity}
        save={{
          pending: edit.isPending,
          error: edit.error,
          saved: savedOnce && edit.isSuccess,
          run: (patch) => {
            setSavedOnce(true);
            edit.mutate(patch);
          },
        }}
      />
      <VisibilityControl
        value={
          visibility.isPending ? (visibility.variables ?? activity.visibility) : activity.visibility
        }
        pending={visibility.isPending}
        failed={visibility.isError}
        onChange={(value) => visibility.mutate(value)}
      />
      <DeleteActivity activity={activity} />
    </div>
  );
}

/** `/activities/[id]`: loads the activity; anonymous visitors go to log in. */
export function ActivityDetailPage({ id }: { id: string }) {
  const t = useTranslations('activities');
  const router = useRouter();
  const query = useQuery({
    queryKey: activityKey(id),
    queryFn: ({ signal }) => fetchActivity(id, signal),
  });
  const error = query.error;
  const anonymous = error instanceof ApiError && error.status === 401;

  useEffect(() => {
    if (anonymous) router.replace(`/login?next=${encodeURIComponent(`/activities/${id}`)}`);
  }, [anonymous, router, id]);

  if (query.data) return <ActivityDetail activity={query.data} />;

  let body;
  if (anonymous) body = <p>{t('list.redirecting')}</p>;
  else if (query.isPending) body = <Skeleton className="h-80" label={t('detail.loading')} />;
  else if (error instanceof ApiError && error.status === 404) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <p>{t('detail.notFound')}</p>
        <Link href="/activities" className="underline">
          {t('detail.back')}
        </Link>
      </div>
    );
  } else {
    body = (
      <Callout variant="critical" title={t('detail.loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('list.retry')}
        </Button>
      </Callout>
    );
  }
  return <div className="mx-auto max-w-page p-4 md:p-6">{body}</div>;
}

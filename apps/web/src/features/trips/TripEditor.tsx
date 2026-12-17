'use client';

import { Button, buttonVariants, Callout, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';

import { useSavedIds } from '@/features/saved-trails/hooks';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  createTrip,
  type DayItem,
  downloadTripGpx,
  fetchDayLine,
  fetchTrip,
  lineEnd,
  MAX_DAYS,
  MAX_NAME,
  MAX_NOTES,
  type Overnight,
  type Trip,
  type TripDay,
  type TripInput,
  tripKey,
  tripsKey,
  updateTrip,
} from './api';
import { DayPicker } from './DayPicker';
import { useFormatDistance } from './format';
import { OvernightPicker } from './OvernightPicker';
import { AutoSplit, OvernightSuggestions } from './Suggestions';
import { TripMap } from './TripMap';
import { StatsList } from './TripTotals';

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

const ERROR_CODES = [
  'validation_error',
  'trip_item_not_found',
  'unauthorized',
  'not_found',
] as const;

interface DraftDay {
  key: number;
  /** `null` when the plan or trail of a saved day no longer exists. */
  item: DayItem | null;
  overnight: Overnight | null;
  notes: string;
}

function itemOf(day: TripDay): DayItem | null {
  if (day.plan) return { kind: 'plan', id: day.plan.id, name: day.plan.name, slug: null };
  if (day.trail) {
    return { kind: 'trail', id: day.trail.id, name: day.trail.name, slug: day.trail.slug };
  }
  return null;
}

function LoginPrompt({ next }: { next: string }) {
  const t = useTranslations('trips');
  return (
    <div className="flex flex-col items-start gap-4">
      <p>{t('editor.loginRequired')}</p>
      <Link
        href={`/login?next=${encodeURIComponent(next)}`}
        className={buttonVariants({ variant: 'primary' })}
      >
        {t('editor.login')}
      </Link>
    </div>
  );
}

function PageShell({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTranslations('trips');
  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 p-4">
      <Link href="/saved" className="inline-flex min-h-11 items-center self-start underline">
        {t('editor.back')}
      </Link>
      <h1 className="text-3xl font-bold">{title}</h1>
      {children}
    </div>
  );
}

/** `/trips/new`. */
export function TripNewPage() {
  const t = useTranslations('trips');
  const { query, anonymous } = useSavedIds();
  let body;
  if (query.isPending) body = <Skeleton className="h-40" label={t('editor.loading')} />;
  else if (anonymous) body = <LoginPrompt next="/trips/new" />;
  else body = <TripEditor trip={null} />;
  return <PageShell title={t('editor.newTitle')}>{body}</PageShell>;
}

/** `/trips/[id]`. */
export function TripEditPage({ id }: { id: string }) {
  const t = useTranslations('trips');
  const query = useQuery({
    queryKey: tripKey(id),
    queryFn: ({ signal }) => fetchTrip(id, signal),
  });
  let body;
  if (query.isPending) {
    body = <Skeleton className="h-40" label={t('editor.loading')} />;
  } else if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    if (status === 401) body = <LoginPrompt next={`/trips/${id}`} />;
    else if (status === 404) body = <Callout variant="critical" title={t('editor.notFound')} />;
    else {
      body = (
        <Callout variant="critical" title={t('editor.loadFailed')}>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {t('list.retry')}
          </Button>
        </Callout>
      );
    }
  } else {
    body = <TripEditor key={query.data.id} trip={query.data} />;
  }
  return <PageShell title={t('editor.editTitle')}>{body}</PageShell>;
}

/** Name, start date and the days of a trip; totals and warnings come from the saved trip. */
export function TripEditor({ trip }: { trip: Trip | null }) {
  const t = useTranslations('trips');
  const router = useRouter();
  const queryClient = useQueryClient();
  const formatDistance = useFormatDistance();
  const nextKey = useRef(0);
  const newKey = () => {
    nextKey.current += 1;
    return nextKey.current;
  };
  const nameId = useId();

  const [saved, setSaved] = useState<Trip | null>(trip);
  const [name, setName] = useState(trip?.name ?? '');
  const [startDate, setStartDate] = useState(trip?.start_date ?? '');
  const [days, setDays] = useState<DraftDay[]>(() =>
    (trip?.days ?? []).map((day) => ({
      key: newKey(),
      item: itemOf(day),
      overnight: day.overnight_poi,
      notes: day.notes ?? '',
    })),
  );
  const [errors, setErrors] = useState<{ name?: string; days?: string }>({});
  const [gpxFailed, setGpxFailed] = useState(false);

  const lines = useQueries({
    queries: days.map((day) => ({
      queryKey: ['trips', 'line', day.item?.kind, day.item?.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchDayLine(day.item as DayItem, signal),
      enabled: day.item !== null,
      staleTime: Infinity,
    })),
  });
  const signature = days
    .map((day, index) => `${day.key}:${lines[index]?.dataUpdatedAt ?? 0}`)
    .join('|');
  const lineData = lines.map((line) => line.data);
  const mapDays = useMemo(
    () => days.map((_, index) => ({ day: index + 1, parts: lineData[index] ?? [] })),
    // `signature` changes exactly when the days or their lines change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature],
  );
  const missingLines = days.some(
    (day, index) => day.item === null || lines[index]?.isError || lines[index]?.data?.length === 0,
  );

  const save = useMutation({
    mutationFn: (body: TripInput) => (saved ? updateTrip(saved.id, body) : createTrip(body)),
    onSuccess: (result) => {
      setSaved(result);
      queryClient.setQueryData(tripKey(result.id), result);
      void queryClient.invalidateQueries({ queryKey: tripsKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: ['trips', 'suggestions'] });
      if (!saved) router.replace(`/trips/${result.id}`);
    },
  });

  function update(key: number, change: Partial<DraftDay>) {
    setDays((current) => current.map((day) => (day.key === key ? { ...day, ...change } : day)));
  }

  function move(index: number, by: -1 | 1) {
    setDays((current) => {
      const next = [...current];
      const [day] = next.splice(index, 1);
      if (day) next.splice(index + by, 0, day);
      return next;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const found: typeof errors = {};
    if (name.trim().length === 0) found.name = t('validation.nameRequired');
    if (days.length === 0) found.days = t('validation.daysRequired');
    else if (days.some((day) => day.item === null)) found.days = t('day.missing');
    setErrors(found);
    if (found.name || found.days) return;
    save.mutate({
      name: name.trim(),
      start_date: startDate || null,
      days: days.map((day, index) => ({
        day_number: index + 1,
        plan_id: day.item?.kind === 'plan' ? day.item.id : null,
        trail_id: day.item?.kind === 'trail' ? day.item.id : null,
        overnight_poi_id: day.overnight?.id ?? null,
        notes: day.notes.trim() || null,
      })),
    });
  }

  async function downloadGpx() {
    if (!saved) return;
    setGpxFailed(false);
    try {
      const blob = await downloadTripGpx(saved.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${saved.name.replace(/[^\p{L}\p{N}]+/gu, '-') || 'montaro'}.gpx`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setGpxFailed(true);
    }
  }

  let saveError: string | null = null;
  if (save.error) {
    const code = save.error instanceof ApiError ? save.error.code : '';
    saveError = (ERROR_CODES as readonly string[]).includes(code)
      ? t(`errors.${code as (typeof ERROR_CODES)[number]}`)
      : t('errors.generic');
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id={nameId}
          label={t('editor.name')}
          value={name}
          maxLength={MAX_NAME}
          required
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
        <Input
          type="date"
          label={t('editor.startDate')}
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
        />
      </div>

      <section aria-labelledby="trip-days" className="flex flex-col gap-3">
        <h2 id="trip-days" className="text-xl font-semibold">
          {t('editor.days')}
        </h2>
        {days.length === 0 ? <p>{t('editor.noDays')}</p> : null}
        <ol className="flex flex-col gap-3">
          {days.map((day, index) => {
            const number = index + 1;
            const line = lines[index];
            const savedDay = saved?.days[index];
            const savedItemId = savedDay ? (savedDay.plan?.id ?? savedDay.trail?.id) : undefined;
            const end =
              day.item === null || line?.isError
                ? null
                : line?.data
                  ? lineEnd(line.data)
                  : undefined;
            return (
              <li
                key={day.key}
                className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3"
              >
                <article aria-labelledby={`trip-day-${day.key}`} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 id={`trip-day-${day.key}`} className="text-base font-semibold">
                        {t('day.title', { day: number })}
                      </h3>
                      <p>
                        {day.item
                          ? t(day.item.kind === 'plan' ? 'day.plan' : 'day.trail', {
                              name: day.item.name,
                            })
                          : t('day.missing')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={t('day.upLabel', { day: number })}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        {t('day.up')}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={t('day.downLabel', { day: number })}
                        disabled={index === days.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        {t('day.down')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={t('day.removeLabel', { day: number })}
                        onClick={() =>
                          setDays((current) => current.filter((other) => other.key !== day.key))
                        }
                      >
                        {t('day.remove')}
                      </Button>
                    </div>
                  </div>
                  <OvernightPicker
                    day={number}
                    end={end}
                    value={day.overnight}
                    onChange={(overnight) => update(day.key, { overnight })}
                  />
                  <OvernightSuggestions
                    tripId={saved?.id ?? null}
                    day={number}
                    stale={savedItemId === undefined || savedItemId !== day.item?.id}
                    value={day.overnight}
                    onChange={(overnight) => update(day.key, { overnight })}
                  />
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`trip-notes-${day.key}`} className="text-sm font-medium">
                      {t('day.notes', { day: number })}
                    </label>
                    <textarea
                      id={`trip-notes-${day.key}`}
                      rows={2}
                      maxLength={MAX_NOTES}
                      value={day.notes}
                      onChange={(event) => update(day.key, { notes: event.target.value })}
                      className={fieldClass}
                    />
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
        <DayPicker
          disabled={days.length >= MAX_DAYS}
          onPick={(item) =>
            setDays((current) => [...current, { key: newKey(), item, overnight: null, notes: '' }])
          }
        />
        {days.length >= MAX_DAYS ? <p>{t('editor.maxDays')}</p> : null}
        {errors.days ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {errors.days}
          </p>
        ) : null}
      </section>

      {days.length === 1 && days[0]?.item ? (
        <AutoSplit
          item={days[0].item}
          onApply={(proposed) =>
            setDays((current) =>
              proposed.map((day, index) => ({
                key: newKey(),
                item: day.item,
                overnight: day.overnight,
                notes: index === 0 ? (current[0]?.notes ?? '') : '',
              })),
            )
          }
        />
      ) : null}

      <TripMap days={mapDays} missing={missingLines} />

      <section aria-labelledby="trip-totals" className="flex flex-col gap-2">
        <h2 id="trip-totals" className="text-xl font-semibold">
          {t('totals.title')}
        </h2>
        {saved ? <StatsList stats={saved.totals} /> : null}
        <p className="text-sm text-text-muted">{t('totals.hint')}</p>
      </section>

      {saved && saved.warnings.length > 0 ? (
        <Callout variant="warning" title={t('warnings.title')}>
          <ul className="flex flex-col gap-1">
            {saved.warnings
              .filter((warning) => warning.code === 'day_not_connected')
              .map((warning) => (
                <li key={warning.day_number}>
                  {t('warnings.dayNotConnected', {
                    day: warning.day_number,
                    previous: warning.day_number - 1,
                    distance: formatDistance(warning.gap_m),
                  })}
                </li>
              ))}
          </ul>
        </Callout>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t('editor.saving') : t('editor.save')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={!saved}
          onClick={() => void downloadGpx()}
        >
          {t('editor.gpx')}
        </Button>
        {!saved ? <p className="text-sm text-text-muted">{t('editor.gpxHint')}</p> : null}
      </div>
      <div aria-live="polite">
        {save.isSuccess && !save.isPending ? <p role="status">{t('editor.saved')}</p> : null}
      </div>
      {saveError ? (
        <p role="alert" className="font-medium text-critical-text">
          {saveError}
        </p>
      ) : null}
      {gpxFailed ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('editor.gpxFailed')}
        </p>
      ) : null}
    </form>
  );
}

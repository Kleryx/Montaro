'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';

import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { GroupMap, type GroupMapData } from '../GroupMap';
import { GroupsGate } from '../GroupsGate';
import { TrailPicker } from '../TrailPicker';
import { createTour, toursKey } from './client';
import { DIFFICULTIES, type Difficulty, MAX_SEATS, MIN_SEATS } from './schemas';
import { useTourCopy } from './ToursPage';

const FIELD = 'rounded-md border border-border-strong bg-surface p-3';

interface Values {
  title: string;
  startAt: string;
  difficulty: Difficulty;
  capacity: string;
  cost: string;
  currency: 'RON' | 'EUR';
  gear: string;
  description: string;
  lon: string;
  lat: string;
  label: string;
  trailId: string | null;
  publish: boolean;
}

type Errors = Partial<Record<'title' | 'startAt' | 'capacity' | 'cost' | 'point', true>>;

const number = (text: string): number | null => {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) ? value : null;
};

export function validate(values: Values, now = new Date()): Errors {
  const errors: Errors = {};
  const title = values.title.trim();
  if (title.length < 1 || title.length > 100) errors.title = true;
  const start = new Date(values.startAt);
  if (!values.startAt || Number.isNaN(start.getTime()) || start <= now) errors.startAt = true;
  const capacity = number(values.capacity);
  if (capacity === null || !Number.isInteger(capacity) || capacity < MIN_SEATS || capacity > MAX_SEATS)
    errors.capacity = true;
  if (values.cost.trim() !== '') {
    const cost = number(values.cost);
    if (cost === null || cost < 0) errors.cost = true;
  }
  const lon = number(values.lon);
  const lat = number(values.lat);
  if (lon === null || lat === null || lon < 20.1 || lon > 29.9 || lat < 43.4 || lat > 48.4)
    errors.point = true;
  return errors;
}

function Form() {
  const c = useTourCopy();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>({
    title: '',
    startAt: '',
    difficulty: 'moderate',
    capacity: '10',
    cost: '',
    currency: 'RON',
    gear: '',
    description: '',
    lon: '',
    lat: '',
    label: '',
    trailId: null,
    publish: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const create = useMutation({
    mutationFn: () => {
      const cost = values.cost.trim() === '' ? null : number(values.cost);
      return createTour({
        title: values.title.trim(),
        trail_id: values.trailId,
        start_at: new Date(values.startAt).toISOString(),
        meeting_point: {
          lon: number(values.lon) ?? 0,
          lat: number(values.lat) ?? 0,
          label: values.label.trim(),
        },
        difficulty: values.difficulty,
        capacity: number(values.capacity) ?? 0,
        cost: cost === null ? null : { amount: cost, currency: values.currency },
        gear: values.gear.trim(),
        description: values.description.trim(),
        publish: values.publish,
      });
    },
    onSuccess: async (tour) => {
      await queryClient.invalidateQueries({ queryKey: toursKey });
      router.push(`/groups/tours/${tour.id}`);
    },
  });

  const mapData = useMemo<GroupMapData>(() => {
    const lon = number(values.lon);
    const lat = number(values.lat);
    return {
      line: null,
      meetingPoint: lon !== null && lat !== null ? { lon, lat } : null,
      checkpoints: [],
    };
  }, [values.lon, values.lat]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length === 0) create.mutate();
  }

  const failure =
    create.error instanceof ApiError && create.error.code === 'network_error'
      ? c.errors.offline
      : null;

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-3xl font-bold">{c.form.title}</h1>
      <Callout variant="info" title={c.detail.safetyTitle}>
        {c.form.safety}
      </Callout>
      {create.error ? (
        <Callout variant="critical" title={c.errors.createFailed}>
          {failure}
        </Callout>
      ) : null}
      <Input
        label={c.form.name}
        value={values.title}
        maxLength={100}
        onChange={(e) => set('title', e.target.value)}
        error={errors.title ? c.errors.name : undefined}
      />
      <Input
        label={c.form.startAt}
        type="datetime-local"
        value={values.startAt}
        onChange={(e) => set('startAt', e.target.value)}
        error={errors.startAt ? c.errors.startAt : undefined}
      />
      <TrailPicker selectedId={values.trailId} onSelect={(id) => set('trailId', id)} />
      <div className="flex flex-col gap-1">
        <label htmlFor="tour-difficulty" className="font-medium">
          {c.form.difficulty}
        </label>
        <select
          id="tour-difficulty"
          className={FIELD}
          value={values.difficulty}
          onChange={(e) => set('difficulty', e.target.value as Difficulty)}
        >
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {c.difficulty[d]}
            </option>
          ))}
        </select>
      </div>
      <Input
        label={c.form.capacity}
        inputMode="numeric"
        value={values.capacity}
        onChange={(e) => set('capacity', e.target.value)}
        error={errors.capacity ? c.errors.capacity : undefined}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={c.form.cost}
          inputMode="decimal"
          value={values.cost}
          onChange={(e) => set('cost', e.target.value)}
          error={errors.cost ? c.errors.cost : undefined}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="tour-currency" className="font-medium">
            {c.form.currency}
          </label>
          <select
            id="tour-currency"
            className={FIELD}
            value={values.currency}
            onChange={(e) => set('currency', e.target.value as 'RON' | 'EUR')}
          >
            <option value="RON">RON</option>
            <option value="EUR">EUR</option>
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="tour-gear" className="font-medium">
          {c.form.gear}
        </label>
        <textarea
          id="tour-gear"
          rows={3}
          maxLength={1000}
          className={FIELD}
          value={values.gear}
          onChange={(e) => set('gear', e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="tour-description" className="font-medium">
          {c.form.description}
        </label>
        <textarea
          id="tour-description"
          rows={4}
          maxLength={2000}
          className={FIELD}
          value={values.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-lg font-semibold">{c.form.meetingPoint}</legend>
        <p className="text-sm text-text-muted">{c.form.meetingHint}</p>
        <GroupMap
          data={mapData}
          onPick={(lon, lat) => setValues((v) => ({ ...v, lon: lon.toFixed(5), lat: lat.toFixed(5) }))}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={c.form.lon}
            inputMode="decimal"
            value={values.lon}
            onChange={(e) => set('lon', e.target.value)}
            error={errors.point ? c.errors.point : undefined}
          />
          <Input
            label={c.form.lat}
            inputMode="decimal"
            value={values.lat}
            onChange={(e) => set('lat', e.target.value)}
          />
        </div>
        <Input
          label={c.form.label}
          value={values.label}
          maxLength={120}
          onChange={(e) => set('label', e.target.value)}
        />
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={values.publish}
          onChange={(e) => set('publish', e.target.checked)}
        />
        {c.form.publish}
      </label>
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? c.form.saving : c.form.save}
      </Button>
    </form>
  );
}

/** `/groups/tours/new`: a public tour, a draft until the organizer publishes it. */
export function NewTourPage() {
  return <GroupsGate next="/groups/tours/new">{() => <Form />}</GroupsGate>;
}

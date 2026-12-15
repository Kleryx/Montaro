'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';

import { fetchPlansPage, plansKey } from '@/features/planner-save/api';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { GroupMap, type GroupMapData } from '../groups/GroupMap';
import { GroupsGate } from '../groups/GroupsGate';
import { TrailPicker } from '../groups/TrailPicker';
import { createTour, getGuideStatus, guideStatusKey, toursKey } from './client';
import {
  DIFFICULTIES,
  type Difficulty,
  LANGUAGES,
  type Language,
  LEVELS,
  type Level,
  MAX_SEATS,
  MIN_SEATS,
} from './schemas';
import { useLanguageName, useTourCopy } from './ToursPage';

const FIELD = 'rounded-md border border-border-strong bg-surface p-3';

interface Values {
  title: string;
  startAt: string;
  difficulty: Difficulty;
  requiredLevel: Level;
  language: Language;
  capacity: string;
  cost: string;
  currency: 'RON' | 'EUR';
  included: string;
  gear: string;
  description: string;
  lon: string;
  lat: string;
  label: string;
  trailId: string | null;
  planId: string;
  publish: boolean;
}

type Errors = Partial<Record<'title' | 'startAt' | 'capacity' | 'cost' | 'point' | 'route', true>>;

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
  const cost = number(values.cost);
  if (cost === null || cost < 0 || cost > 100000) errors.cost = true;
  if ((values.trailId === null) === (values.planId === '')) errors.route = true;
  const lon = number(values.lon);
  const lat = number(values.lat);
  if (lon === null || lat === null || lon < 20.1 || lon > 29.9 || lat < 43.4 || lat > 48.4)
    errors.point = true;
  return errors;
}

function Form() {
  const c = useTourCopy();
  const locale = useLocale();
  const languageName = useLanguageName();
  const plans = useQuery({
    queryKey: [...plansKey, 'tour-form'],
    queryFn: ({ signal }) => fetchPlansPage(null, signal),
    retry: false,
  });
  const router = useRouter();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>({
    title: '',
    startAt: '',
    difficulty: 'moderate',
    requiredLevel: 'beginner',
    language: locale === 'en' ? 'en' : 'ro',
    capacity: '10',
    cost: '',
    currency: 'RON',
    included: '',
    gear: '',
    description: '',
    lon: '',
    lat: '',
    label: '',
    trailId: null,
    planId: '',
    publish: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const create = useMutation({
    mutationFn: () => {
      return createTour({
        title: values.title.trim(),
        trail_id: values.trailId,
        plan_id: values.planId || null,
        start_at: new Date(values.startAt).toISOString(),
        meeting_point: {
          lon: number(values.lon) ?? 0,
          lat: number(values.lat) ?? 0,
          label: values.label.trim(),
        },
        difficulty: values.difficulty,
        required_level: values.requiredLevel,
        language: values.language,
        capacity: number(values.capacity) ?? 0,
        cost: { amount: number(values.cost) ?? 0, currency: values.currency },
        included: values.included.trim(),
        gear: values.gear.trim(),
        description: values.description.trim(),
        publish: values.publish,
      });
    },
    onSuccess: async (tour) => {
      await queryClient.invalidateQueries({ queryKey: toursKey });
      router.push(`/tours/${tour.id}`);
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
    create.error instanceof ApiError
      ? create.error.code === 'network_error'
        ? c.errors.offline
        : create.error.code === 'guide_verification_required'
          ? c.errors.guideRequired
          : create.error.status === 404
            ? c.errors.notYours
            : null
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
      <fieldset className="flex flex-col gap-3">
        <legend className="text-lg font-semibold">{c.form.route}</legend>
        <p className="text-sm text-text-muted">{c.form.routeHint}</p>
        {errors.route ? <p role="alert">{c.errors.route}</p> : null}
        <TrailPicker selectedId={values.trailId} onSelect={(id) => set('trailId', id)} />
        <div className="flex flex-col gap-1">
          <label htmlFor="tour-plan" className="font-medium">
            {c.form.plan}
          </label>
          <select
            id="tour-plan"
            className={FIELD}
            value={values.planId}
            onChange={(e) => set('planId', e.target.value)}
          >
            <option value="">{c.form.planNone}</option>
            {(plans.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {plans.isError ? <p role="alert">{c.form.planLoadFailed}</p> : null}
        </div>
      </fieldset>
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
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="tour-required-level" className="font-medium">
            {c.form.requiredLevel}
          </label>
          <select
            id="tour-required-level"
            className={FIELD}
            value={values.requiredLevel}
            onChange={(e) => set('requiredLevel', e.target.value as Level)}
          >
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {c.levels[l]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="tour-language" className="font-medium">
            {c.form.language}
          </label>
          <select
            id="tour-language"
            className={FIELD}
            value={values.language}
            onChange={(e) => set('language', e.target.value as Language)}
          >
            {LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </select>
        </div>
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
      <p className="text-sm text-text-muted">{c.form.costHint}</p>
      <div className="flex flex-col gap-1">
        <label htmlFor="tour-included" className="font-medium">
          {c.form.included}
        </label>
        <textarea
          id="tour-included"
          rows={3}
          maxLength={1000}
          className={FIELD}
          value={values.included}
          onChange={(e) => set('included', e.target.value)}
        />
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

/** The form is only for verified guides; the API checks it too (403), this just spares the wait. */
function GuideOnly() {
  const c = useTourCopy();
  const status = useQuery({
    queryKey: guideStatusKey,
    queryFn: ({ signal }) => getGuideStatus(signal),
    retry: false,
  });
  if (status.isPending) return <p role="status">{c.loading}</p>;
  if (status.isError) return <Callout variant="critical" title={c.guideCheckFailed} />;
  if (!status.data.verified) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        <Callout variant="warning" title={c.guideOnly} />
        <Link href="/guides/apply" className="underline">
          {c.becomeGuide}
        </Link>
      </div>
    );
  }
  return <Form />;
}

/** `/tours/new`: a guided tour, a draft until the verified guide publishes it. */
export function NewTourPage() {
  return <GroupsGate next="/tours/new">{() => <GuideOnly />}</GroupsGate>;
}

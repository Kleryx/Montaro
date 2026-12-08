'use client';

import { Button, Callout, Input, Select } from '@montaro/ui';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useMemo, useState } from 'react';

import { ApiError } from '@/lib/api';

import { AlertBanner } from './AlertBanner';
import { createAlert, getArea, updateAlert } from './client';
import {
  errorField,
  errorKey,
  fromLocalInput,
  isHttpsUrl,
  parseMonthDay,
  toLocalInput,
  toMonthDay,
} from './display';
import { type AreaState, type Drawing, GeometryEditor } from './GeometryEditor';
import { buildGeometry, draftFromGeometry } from './geometry';
import { type Picked, TargetPicker } from './TargetPicker';
import {
  ALERT_TYPES,
  type Alert,
  type AlertInput,
  type AlertType,
  type Geometry,
  type Recurrence,
  SEVERITIES,
  type Severity,
} from './schemas';

const MAX_TEXT = 2000;

type Field =
  | 'titleRo'
  | 'titleEn'
  | 'bodyRo'
  | 'bodyEn'
  | 'sourceName'
  | 'sourceUrl'
  | 'publishedAt'
  | 'validFrom'
  | 'validUntil'
  | 'recurrence'
  | 'geometry'
  | 'targets';
type Errors = Partial<Record<Field, string>>;

interface Values {
  type: AlertType;
  severity: Severity;
  titleRo: string;
  titleEn: string;
  bodyRo: string;
  bodyEn: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  validFrom: string;
  validUntil: string;
  recurring: boolean;
  fromMonth: string;
  fromDay: string;
  untilMonth: string;
  untilDay: string;
}

function nowLocal(): string {
  return toLocalInput(new Date().toISOString());
}

function initialValues(alert: Alert | null): Values {
  if (!alert) {
    const now = nowLocal();
    return {
      type: 'closure',
      severity: 'warning',
      titleRo: '',
      titleEn: '',
      bodyRo: '',
      bodyEn: '',
      sourceName: '',
      sourceUrl: '',
      publishedAt: now,
      validFrom: now,
      validUntil: '',
      recurring: false,
      fromMonth: '',
      fromDay: '',
      untilMonth: '',
      untilDay: '',
    };
  }
  const from = alert.recurrence ? parseMonthDay(alert.recurrence.from) : null;
  const until = alert.recurrence ? parseMonthDay(alert.recurrence.until) : null;
  return {
    type: alert.type,
    severity: alert.severity,
    titleRo: alert.title.ro,
    titleEn: alert.title.en ?? '',
    bodyRo: alert.body.ro,
    bodyEn: alert.body.en ?? '',
    sourceName: alert.source.name,
    sourceUrl: alert.source.url,
    publishedAt: toLocalInput(alert.published_at),
    validFrom: toLocalInput(alert.valid_from),
    validUntil: toLocalInput(alert.valid_until),
    recurring: alert.recurrence != null,
    fromMonth: from ? String(from.month) : '',
    fromDay: from ? String(from.day) : '',
    untilMonth: until ? String(until.month) : '',
    untilDay: until ? String(until.day) : '',
  };
}

/** The recurrence the form describes: `null` when off, `undefined` when a date is missing or wrong. */
function recurrenceOf(values: Values): Recurrence | null | undefined {
  if (!values.recurring) return null;
  const from = toMonthDay(values.fromMonth, values.fromDay);
  const until = toMonthDay(values.untilMonth, values.untilDay);
  return from && until ? { type: 'yearly', from, until } : undefined;
}

/** Local checks, run before anything is sent: the source and the validity first of all. */
export function validate(
  values: Values,
  geometry: Geometry | null,
  now: Date,
  t: (key: string) => string,
): Errors {
  const errors: Errors = {};
  if (!values.titleRo.trim()) errors.titleRo = t('errors.requiredRo');
  else if (values.titleRo.length > MAX_TEXT) errors.titleRo = t('errors.tooLong');
  if (!values.bodyRo.trim()) errors.bodyRo = t('errors.requiredRo');
  else if (values.bodyRo.length > MAX_TEXT) errors.bodyRo = t('errors.tooLong');
  if (values.titleEn.length > MAX_TEXT) errors.titleEn = t('errors.tooLong');
  if (values.bodyEn.length > MAX_TEXT) errors.bodyEn = t('errors.tooLong');
  if (!values.sourceName.trim()) errors.sourceName = t('errors.sourceNameRequired');
  if (!isHttpsUrl(values.sourceUrl)) errors.sourceUrl = t('errors.sourceUrlRequired');

  const published = fromLocalInput(values.publishedAt);
  const from = fromLocalInput(values.validFrom);
  const until = fromLocalInput(values.validUntil);
  if (!published) errors.publishedAt = t('errors.dateInvalid');
  else if (new Date(published).getTime() > now.getTime()) {
    errors.publishedAt = t('errors.publishedFuture');
  }
  if (!from) errors.validFrom = t('errors.dateInvalid');
  if (values.validUntil && !until) errors.validUntil = t('errors.dateInvalid');
  else if (from && until && new Date(until).getTime() <= new Date(from).getTime()) {
    errors.validUntil = t('errors.invalidValidity');
  }
  if (recurrenceOf(values) === undefined) errors.recurrence = t('errors.recurrenceInvalid');
  if (!geometry) errors.geometry = t('errors.geometryRequired');
  return errors;
}

function TextArea({
  label,
  hint,
  error,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      <textarea
        id={id}
        rows={4}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
        }
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-md border border-border-strong bg-surface p-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      {error ? (
        <p id={errorId} className="font-semibold text-critical-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The union of the park admin's areas, loaded one by one; a failure means the outline is unknown. */
function useAreaState(scopeAreaIds: string[] | null): AreaState {
  const ids = scopeAreaIds ?? [];
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['admin', 'alerts', 'area', id],
      queryFn: ({ signal }: { signal: AbortSignal }) => getArea(id, signal),
      retry: false,
    })),
  });
  if (scopeAreaIds === null) return { status: 'none' };
  if (results.some((r) => r.isPending)) return { status: 'loading' };
  if (results.length === 0 || results.some((r) => r.isError || !r.data)) {
    return { status: 'unknown' };
  }
  const areas = results.map((r) => r.data).filter((a): a is NonNullable<typeof a> => !!a);
  const polygons: unknown[] = [];
  for (const area of areas) {
    if (area.geometry.type === 'Polygon') polygons.push(area.geometry.coordinates);
    else if (area.geometry.type === 'MultiPolygon' && Array.isArray(area.geometry.coordinates)) {
      polygons.push(...(area.geometry.coordinates as unknown[]));
    }
  }
  return {
    status: 'ready',
    names: areas.map((a) => a.name),
    geometry: polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : null,
  };
}

interface Props {
  /** The alert being edited, or `null` for a new one. */
  alert: Alert | null;
  /** `null` for editors and admins; the ids of the areas of a park admin otherwise. */
  scopeAreaIds: string[] | null;
  onSaved: (alert: Alert) => void;
  onCancel: () => void;
}

/** Creates or edits an official alert; no alert is saved without its source. */
export function AlertForm({ alert, scopeAreaIds, onSaved, onCancel }: Props) {
  const t = useTranslations('admin-alerts');
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>(() => initialValues(alert));
  const draft = useMemo(() => (alert ? draftFromGeometry(alert.geometry) : null), [alert]);
  const [drawing, setDrawing] = useState<Drawing>(draft ?? { mode: 'polygon', points: [] });
  const [trails, setTrails] = useState<Picked[]>(
    () => alert?.trail_ids.map((id) => ({ id, name: null })) ?? [],
  );
  const [areas, setAreas] = useState<Picked[]>(
    () => alert?.area_ids.map((id) => ({ id, name: null })) ?? [],
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [previewLocale, setPreviewLocale] = useState<'ro' | 'en'>('ro');
  const areaState = useAreaState(scopeAreaIds);

  const geometry = buildGeometry(drawing.mode, drawing.points);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };

  const mutation = useMutation({
    mutationFn: (input: AlertInput) => (alert ? updateAlert(alert.id, input) : createAlert(input)),
    onSuccess: (result) => {
      setSaved(true);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
      onSaved(result);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : 'generic';
      const message = t(`errors.${errorKey(error)}`);
      const field = errorField(
        error instanceof ApiError && error.status === 403 ? 'forbidden' : code,
      );
      const next: Errors = {};
      if (field === 'source') {
        next.sourceName = message;
        next.sourceUrl = message;
      } else if (field === 'validity') next.validUntil = message;
      else if (field === 'publishedAt') next.publishedAt = message;
      else if (field === 'recurrence') next.recurrence = message;
      else if (field === 'geometry') next.geometry = message;
      else if (field === 'targets') next.targets = message;
      setErrors(next);
      setFormError(Object.keys(next).length > 0 ? t('form.fixErrors') : message);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values, geometry, new Date(), (key) => t(key as never));
    setErrors(found);
    if (Object.keys(found).length > 0 || !geometry) {
      setFormError(t('form.fixErrors'));
      return;
    }
    setFormError(null);
    mutation.mutate({
      type: values.type,
      severity: values.severity,
      title: { ro: values.titleRo.trim(), en: values.titleEn.trim() || null },
      body: { ro: values.bodyRo.trim(), en: values.bodyEn.trim() || null },
      source: { name: values.sourceName.trim(), url: values.sourceUrl.trim() },
      published_at: fromLocalInput(values.publishedAt) as string,
      valid_from: fromLocalInput(values.validFrom) as string,
      valid_until: fromLocalInput(values.validUntil),
      recurrence: recurrenceOf(values) ?? null,
      geometry,
      trail_ids: trails.map((item) => item.id),
      area_ids: areas.map((item) => item.id),
    });
  };

  const previewAlert = {
    type: values.type,
    severity: values.severity,
    title: { ro: values.titleRo.trim(), en: values.titleEn.trim() || null },
    body: { ro: values.bodyRo.trim(), en: values.bodyEn.trim() || null },
    source: {
      name: values.sourceName.trim(),
      url: isHttpsUrl(values.sourceUrl) ? values.sourceUrl.trim() : '',
    },
    valid_from: fromLocalInput(values.validFrom),
    valid_until: fromLocalInput(values.validUntil),
    published_at: fromLocalInput(values.publishedAt),
  };
  const recurrence = recurrenceOf(values);
  const dayText = (value: string) => {
    const parsed = parseMonthDay(value);
    return parsed
      ? t('recurrence.date', {
          day: parsed.day,
          month: t(`recurrence.months.${parsed.month}` as never),
        })
      : '';
  };
  const recurrencePreview = recurrence
    ? t('recurrence.preview', { from: dayText(recurrence.from), until: dayText(recurrence.until) })
    : null;
  const englishMissing = previewLocale === 'en' && !(values.titleEn.trim() && values.bodyEn.trim());

  return (
    <form
      aria-label={alert ? t('form.editTitle') : t('form.newTitle')}
      noValidate
      onSubmit={onSubmit}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={t('form.type')}
          value={values.type}
          onValueChange={(value) => set('type', value as AlertType)}
          options={ALERT_TYPES.map((type) => ({ value: type, label: t(`types.${type}`) }))}
        />
        <Select
          label={t('form.severity')}
          value={values.severity}
          onValueChange={(value) => set('severity', value as Severity)}
          options={SEVERITIES.map((s) => ({ value: s, label: t(`severity.${s}`) }))}
        />
      </div>

      <Input
        label={t('form.titleRo')}
        value={values.titleRo}
        error={errors.titleRo}
        onChange={(event) => set('titleRo', event.target.value)}
      />
      <Input
        label={t('form.titleEn')}
        hint={t('form.enHint')}
        value={values.titleEn}
        error={errors.titleEn}
        onChange={(event) => set('titleEn', event.target.value)}
      />
      <TextArea
        label={t('form.bodyRo')}
        value={values.bodyRo}
        error={errors.bodyRo}
        onChange={(value) => set('bodyRo', value)}
      />
      <TextArea
        label={t('form.bodyEn')}
        hint={t('form.enHint')}
        value={values.bodyEn}
        error={errors.bodyEn}
        onChange={(value) => set('bodyEn', value)}
      />

      <fieldset className="space-y-3 rounded-md border border-border-strong p-3">
        <legend className="px-1 font-semibold">{t('form.sourceLegend')}</legend>
        <p className="text-text-muted">{t('form.sourceHint')}</p>
        <Input
          label={t('form.sourceName')}
          value={values.sourceName}
          error={errors.sourceName}
          required
          onChange={(event) => set('sourceName', event.target.value)}
        />
        <Input
          label={t('form.sourceUrl')}
          type="url"
          inputMode="url"
          value={values.sourceUrl}
          error={errors.sourceUrl}
          required
          onChange={(event) => set('sourceUrl', event.target.value)}
        />
      </fieldset>

      <fieldset className="space-y-3 rounded-md border border-border-strong p-3">
        <legend className="px-1 font-semibold">{t('form.validityLegend')}</legend>
        <Input
          label={t('form.publishedAt')}
          type="datetime-local"
          value={values.publishedAt}
          error={errors.publishedAt}
          onChange={(event) => set('publishedAt', event.target.value)}
        />
        <Input
          label={t('form.validFrom')}
          type="datetime-local"
          value={values.validFrom}
          error={errors.validFrom}
          onChange={(event) => set('validFrom', event.target.value)}
        />
        <Input
          label={t('form.validUntil')}
          hint={t('form.validUntilHint')}
          type="datetime-local"
          value={values.validUntil}
          error={errors.validUntil}
          onChange={(event) => set('validUntil', event.target.value)}
        />
        <div className="space-y-3">
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              checked={values.recurring}
              aria-describedby="alert-recurrence-hint"
              onChange={(event) => set('recurring', event.target.checked)}
              className="size-6 accent-focus"
            />
            {t('form.recurring')}
          </label>
          <p id="alert-recurrence-hint" className="text-sm text-text-muted">
            {t('form.recurringHint')}
          </p>
          {values.recurring ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t('form.recurrenceFromMonth')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={values.fromMonth}
                  onChange={(event) => set('fromMonth', event.target.value)}
                />
                <Input
                  label={t('form.recurrenceFromDay')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={31}
                  value={values.fromDay}
                  onChange={(event) => set('fromDay', event.target.value)}
                />
                <Input
                  label={t('form.recurrenceUntilMonth')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={values.untilMonth}
                  onChange={(event) => set('untilMonth', event.target.value)}
                />
                <Input
                  label={t('form.recurrenceUntilDay')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={31}
                  value={values.untilDay}
                  onChange={(event) => set('untilDay', event.target.value)}
                />
              </div>
              {errors.recurrence ? (
                <p role="alert" className="font-semibold text-critical-text">
                  {errors.recurrence}
                </p>
              ) : null}
              {recurrencePreview ? (
                <p aria-live="polite" className="font-medium">
                  {recurrencePreview}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </fieldset>

      <GeometryEditor
        drawing={drawing}
        onChange={(next) => {
          setDrawing(next);
          setSaved(false);
        }}
        error={errors.geometry}
        area={areaState}
        unsupportedExisting={alert !== null && draft === null}
      />

      <TargetPicker
        trails={trails}
        areas={areas}
        onTrails={setTrails}
        onAreas={setAreas}
        error={errors.targets}
      />

      <section aria-labelledby="alert-preview" className="space-y-2">
        <h2 id="alert-preview" className="text-lg font-semibold">
          {t('preview.title')}
        </h2>
        <p className="text-text-muted">{t('preview.intro')}</p>
        <div role="group" aria-label={t('preview.language')} className="flex gap-2">
          {(['ro', 'en'] as const).map((locale) => (
            <Button
              key={locale}
              type="button"
              variant={previewLocale === locale ? 'primary' : 'secondary'}
              aria-pressed={previewLocale === locale}
              onClick={() => setPreviewLocale(locale)}
            >
              {t(`preview.${locale}`)}
            </Button>
          ))}
        </div>
        {englishMissing ? <p className="text-text-muted">{t('preview.enFallback')}</p> : null}
        <AlertBanner alert={previewAlert} locale={previewLocale} />
      </section>

      <div aria-live="polite" className="space-y-2">
        {formError ? <Callout variant="critical" title={formError} /> : null}
        {saved ? <p className="font-semibold">{t('form.saved')}</p> : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('form.saving') : t('form.save')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('form.cancel')}
        </Button>
      </div>
    </form>
  );
}

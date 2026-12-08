'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { fromLocalInput, isHttpsUrl, toLocalInput } from '@/features/admin-alerts/display';
import { ApiError } from '@/lib/api';

import { AreaPicker, type PickedArea } from './AreaPicker';
import { BULLETINS_KEY, createBulletin, updateBulletin } from './client';
import { errorField, errorKey } from './display';
import { type Bulletin, type BulletinInput, LEVELS, MAX_THRESHOLD_M } from './schemas';

const MAX_NOTE = 2000;

type Field =
  | 'levelBelow'
  | 'levelAbove'
  | 'threshold'
  | 'sourceName'
  | 'sourceUrl'
  | 'publishedAt'
  | 'validFrom'
  | 'validUntil'
  | 'noteRo'
  | 'noteEn'
  | 'areas';
type Errors = Partial<Record<Field, string>>;

export interface Values {
  levelBelow: string;
  levelAbove: string;
  threshold: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  validFrom: string;
  validUntil: string;
  noteRo: string;
  noteEn: string;
}

function initialValues(bulletin: Bulletin | null): Values {
  if (!bulletin) {
    // No level is preselected: the editor must copy it from the bulletin.
    return {
      levelBelow: '',
      levelAbove: '',
      threshold: '',
      sourceName: '',
      sourceUrl: '',
      publishedAt: toLocalInput(new Date().toISOString()),
      validFrom: '',
      validUntil: '',
      noteRo: '',
      noteEn: '',
    };
  }
  return {
    levelBelow: String(bulletin.level_below),
    levelAbove: String(bulletin.level_above),
    threshold: String(bulletin.elevation_threshold_m),
    sourceName: bulletin.source_name,
    sourceUrl: bulletin.source_url,
    publishedAt: toLocalInput(bulletin.published_at),
    validFrom: toLocalInput(bulletin.valid_from),
    validUntil: toLocalInput(bulletin.valid_until),
    noteRo: bulletin.note_ro ?? '',
    noteEn: bulletin.note_en ?? '',
  };
}

/** Local checks, run before anything is sent: the source and the period first of all. */
export function validate(
  values: Values,
  areaCount: number,
  now: Date,
  t: (key: string) => string,
): Errors {
  const errors: Errors = {};
  if (!values.sourceName.trim()) errors.sourceName = t('admin.errors.sourceNameRequired');
  if (!isHttpsUrl(values.sourceUrl)) errors.sourceUrl = t('admin.errors.sourceUrlRequired');

  const from = fromLocalInput(values.validFrom);
  const until = fromLocalInput(values.validUntil);
  if (!from) errors.validFrom = t('admin.errors.dateInvalid');
  if (!until) errors.validUntil = t('admin.errors.dateInvalid');
  else if (from && new Date(until).getTime() <= new Date(from).getTime()) {
    errors.validUntil = t('admin.errors.invalidValidity');
  }
  const published = fromLocalInput(values.publishedAt);
  if (!published) errors.publishedAt = t('admin.errors.dateInvalid');
  else if (new Date(published).getTime() > now.getTime()) {
    errors.publishedAt = t('admin.errors.publishedFuture');
  }

  if (!values.levelBelow) errors.levelBelow = t('admin.errors.levelRequired');
  if (!values.levelAbove) errors.levelAbove = t('admin.errors.levelRequired');
  const threshold = Number(values.threshold);
  if (
    values.threshold.trim() === '' ||
    !Number.isInteger(threshold) ||
    threshold < 1 ||
    threshold > MAX_THRESHOLD_M
  ) {
    errors.threshold = t('admin.errors.thresholdInvalid');
  }
  if (values.noteRo.length > MAX_NOTE) errors.noteRo = t('admin.errors.tooLong');
  if (values.noteEn.length > MAX_NOTE) errors.noteEn = t('admin.errors.tooLong');
  if (areaCount === 0) errors.areas = t('admin.errors.areasRequired');
  return errors;
}

function LevelSelect({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('avalanche');
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      <select
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <option value="">{t('admin.form.levelPlaceholder')}</option>
        {LEVELS.map((level) => (
          <option key={level} value={level}>
            {t('admin.form.level', { level, name: t(`scale.${level}`) })}
          </option>
        ))}
      </select>
      {error ? (
        <p id={errorId} className="text-sm font-medium text-critical-text">
          {error}
        </p>
      ) : null}
    </div>
  );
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
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
        }
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-md border border-border-strong bg-surface p-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      {hint ? (
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm font-medium text-critical-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface Props {
  /** The bulletin being edited, or `null` for a new one. */
  bulletin: Bulletin | null;
  onSaved: (bulletin: Bulletin) => void;
  onCancel: () => void;
}

/** Creates or edits an official bulletin; no bulletin is saved without its source and period. */
export function BulletinForm({ bulletin, onSaved, onCancel }: Props) {
  const t = useTranslations('avalanche');
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>(() => initialValues(bulletin));
  const [areas, setAreas] = useState<PickedArea[]>(
    () => bulletin?.areas.map((area) => ({ id: area.id, name: area.name })) ?? [],
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const mutation = useMutation({
    mutationFn: (input: BulletinInput) =>
      bulletin ? updateBulletin(bulletin.id, input) : createBulletin(input),
    onSuccess: (result) => {
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: BULLETINS_KEY });
      onSaved(result);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : 'generic';
      const message = t(`admin.errors.${errorKey(error)}`);
      const field = errorField(code);
      const next: Errors = {};
      if (field === 'source') {
        next.sourceName = message;
        next.sourceUrl = message;
      } else if (field === 'validity') next.validUntil = message;
      else if (field === 'publishedAt') next.publishedAt = message;
      else if (field === 'areas') next.areas = message;
      setErrors(next);
      setFormError(Object.keys(next).length > 0 ? t('admin.form.fixErrors') : message);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values, areas.length, new Date(), (key) => t(key as never));
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError(t('admin.form.fixErrors'));
      return;
    }
    setFormError(null);
    mutation.mutate({
      valid_from: fromLocalInput(values.validFrom) as string,
      valid_until: fromLocalInput(values.validUntil) as string,
      level_below: Number(values.levelBelow),
      level_above: Number(values.levelAbove),
      elevation_threshold_m: Number(values.threshold),
      source_name: values.sourceName.trim(),
      source_url: values.sourceUrl.trim(),
      published_at: fromLocalInput(values.publishedAt) as string,
      note_ro: values.noteRo.trim() || null,
      note_en: values.noteEn.trim() || null,
      area_ids: areas.map((area) => area.id),
    });
  };

  return (
    <form
      aria-label={bulletin ? t('admin.form.editTitle') : t('admin.form.newTitle')}
      noValidate
      onSubmit={onSubmit}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LevelSelect
          label={t('admin.form.levelBelow')}
          value={values.levelBelow}
          error={errors.levelBelow}
          onChange={(value) => set('levelBelow', value)}
        />
        <LevelSelect
          label={t('admin.form.levelAbove')}
          value={values.levelAbove}
          error={errors.levelAbove}
          onChange={(value) => set('levelAbove', value)}
        />
      </div>
      <Input
        label={t('admin.form.threshold')}
        hint={t('admin.form.thresholdHint')}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_THRESHOLD_M}
        step={1}
        value={values.threshold}
        error={errors.threshold}
        onChange={(event) => set('threshold', event.target.value)}
      />

      <fieldset className="space-y-3 rounded-md border border-border-strong p-3">
        <legend className="px-1 font-semibold">{t('admin.form.sourceLegend')}</legend>
        <p className="text-text-muted">{t('admin.form.sourceHint')}</p>
        <Input
          label={t('admin.form.sourceName')}
          value={values.sourceName}
          error={errors.sourceName}
          required
          onChange={(event) => set('sourceName', event.target.value)}
        />
        <Input
          label={t('admin.form.sourceUrl')}
          type="url"
          inputMode="url"
          value={values.sourceUrl}
          error={errors.sourceUrl}
          required
          onChange={(event) => set('sourceUrl', event.target.value)}
        />
      </fieldset>

      <fieldset className="space-y-3 rounded-md border border-border-strong p-3">
        <legend className="px-1 font-semibold">{t('admin.form.periodLegend')}</legend>
        <Input
          label={t('admin.form.publishedAt')}
          type="datetime-local"
          value={values.publishedAt}
          error={errors.publishedAt}
          onChange={(event) => set('publishedAt', event.target.value)}
        />
        <Input
          label={t('admin.form.validFrom')}
          type="datetime-local"
          value={values.validFrom}
          error={errors.validFrom}
          required
          onChange={(event) => set('validFrom', event.target.value)}
        />
        <Input
          label={t('admin.form.validUntil')}
          type="datetime-local"
          value={values.validUntil}
          error={errors.validUntil}
          required
          onChange={(event) => set('validUntil', event.target.value)}
        />
      </fieldset>

      <AreaPicker areas={areas} onChange={setAreas} error={errors.areas} />

      <TextArea
        label={t('admin.form.noteRo')}
        value={values.noteRo}
        error={errors.noteRo}
        onChange={(value) => set('noteRo', value)}
      />
      <TextArea
        label={t('admin.form.noteEn')}
        hint={t('admin.form.noteHint')}
        value={values.noteEn}
        error={errors.noteEn}
        onChange={(value) => set('noteEn', value)}
      />

      <div aria-live="polite" className="space-y-2">
        {formError ? <Callout variant="critical" title={formError} /> : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('admin.form.saving') : t('admin.form.save')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('admin.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

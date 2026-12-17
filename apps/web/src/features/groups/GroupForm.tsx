'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';

import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { createGroup, groupsKey } from './client';
import {
  type GroupErrors,
  type GroupFormValues,
  parseCoordinate,
  toIso,
  validateGroup,
} from './form';
import { GroupMap, type GroupMapData } from './GroupMap';
import { NoTrackingNotice } from './NoTrackingNotice';
import { TrailPicker } from './TrailPicker';

/** `/groups/new`: name, date, plan or trail, meeting point on the map, notes. */
export function GroupForm({ planId }: { planId?: string | null }) {
  const t = useTranslations('groups');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<GroupFormValues>({
    name: '',
    planId: planId ?? null,
    trailId: null,
    startAt: '',
    hasPoint: false,
    lon: '',
    lat: '',
    label: '',
    notes: '',
  });
  const [errors, setErrors] = useState<GroupErrors>({});

  const create = useMutation({
    mutationFn: () => {
      const lon = parseCoordinate(values.lon, 180);
      const lat = parseCoordinate(values.lat, 90);
      return createGroup({
        name: values.name.trim(),
        plan_id: values.planId,
        trail_id: values.trailId,
        start_at: toIso(values.startAt),
        meeting_point:
          values.hasPoint && lon !== null && lat !== null
            ? { lon, lat, label: values.label.trim() }
            : null,
        notes: values.notes,
      });
    },
    onSuccess: async (group) => {
      await queryClient.invalidateQueries({ queryKey: groupsKey });
      router.push(`/groups/${group.id}`);
    },
  });

  const set = <K extends keyof GroupFormValues>(key: K, value: GroupFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);

  const mapData = useMemo<GroupMapData>(() => {
    const lon = parseCoordinate(values.lon, 180);
    const lat = parseCoordinate(values.lat, 90);
    return {
      line: null,
      meetingPoint: values.hasPoint && lon !== null && lat !== null ? { lon, lat } : null,
      checkpoints: [],
    };
  }, [values.hasPoint, values.lon, values.lat]);

  function pick(lon: number, lat: number) {
    setValues((current) => ({
      ...current,
      hasPoint: true,
      lon: lon.toFixed(5),
      lat: lat.toFixed(5),
    }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateGroup(values);
    setErrors(found);
    if (Object.keys(found).length === 0) create.mutate();
  }

  const failure =
    create.error instanceof ApiError && create.error.code === 'network_error'
      ? t('errors.offline')
      : null;

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex max-w-page-narrow flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('new.title')}</h1>
      <NoTrackingNotice />
      {create.error ? (
        <Callout variant="critical" title={t('errors.createFailed')}>
          {failure}
        </Callout>
      ) : null}
      <Input
        label={t('form.name')}
        value={values.name}
        onChange={(e) => set('name', e.target.value)}
        error={message(errors.name)}
      />
      <Input
        label={t('form.startAt')}
        type="datetime-local"
        value={values.startAt}
        onChange={(e) => set('startAt', e.target.value)}
        error={message(errors.startAt)}
      />
      {values.planId ? (
        <div className="flex flex-wrap items-center gap-2">
          <p>{t('form.savedPlan')}</p>
          <Button variant="ghost" onClick={() => set('planId', null)}>
            {t('form.clearPlan')}
          </Button>
        </div>
      ) : (
        <TrailPicker selectedId={values.trailId} onSelect={(id) => set('trailId', id)} />
      )}
      {errors.trailId ? <p role="alert">{message(errors.trailId)}</p> : null}

      <fieldset className="flex flex-col gap-3">
        <legend className="text-lg font-semibold">{t('form.meetingPoint')}</legend>
        <p className="text-sm text-text-muted">{t('form.meetingPointHint')}</p>
        <GroupMap data={mapData} onPick={pick} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t('form.lon')}
            inputMode="decimal"
            value={values.lon}
            onChange={(e) => setValues((c) => ({ ...c, lon: e.target.value, hasPoint: true }))}
            error={message(errors.lon)}
          />
          <Input
            label={t('form.lat')}
            inputMode="decimal"
            value={values.lat}
            onChange={(e) => setValues((c) => ({ ...c, lat: e.target.value, hasPoint: true }))}
            error={message(errors.lat)}
          />
        </div>
        <Input
          label={t('form.pointLabel')}
          value={values.label}
          onChange={(e) => setValues((c) => ({ ...c, label: e.target.value, hasPoint: true }))}
          error={message(errors.label)}
        />
        {values.hasPoint ? (
          <Button
            variant="secondary"
            onClick={() =>
              setValues((c) => ({ ...c, hasPoint: false, lon: '', lat: '', label: '' }))
            }
          >
            {t('form.removePoint')}
          </Button>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor="group-notes" className="font-medium">
          {t('form.notes')}
        </label>
        <textarea
          id="group-notes"
          rows={4}
          value={values.notes}
          onChange={(e) => set('notes', e.target.value)}
          aria-invalid={errors.notes ? true : undefined}
          aria-describedby={errors.notes ? 'group-notes-error' : undefined}
          className="rounded-md border border-border-strong bg-surface p-3"
        />
        {errors.notes ? (
          <p id="group-notes-error" role="alert">
            {message(errors.notes)}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  );
}

'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/lib/api';

import { createTripPlan, tripPlansKey } from './client';
import { toIso, type TripFormValues, validateTrip } from './form';
import { TrailPicker } from './TrailPicker';

const empty: TripFormValues = {
  planId: null,
  trailId: null,
  startAt: '',
  returnAt: '',
  contactName: '',
  contactEmail: '',
  notes: '',
};

export function TripForm({ planId }: { planId?: string | null }) {
  const t = useTranslations('trip-plans');
  const queryClient = useQueryClient();
  const [values, setValues] = useState<TripFormValues>({ ...empty, planId: planId ?? null });
  const [errors, setErrors] = useState<Partial<Record<keyof TripFormValues, string>>>({});
  const [done, setDone] = useState(false);

  const create = useMutation({
    mutationFn: () =>
      createTripPlan({
        plan_id: values.planId,
        trail_id: values.trailId,
        start_at: toIso(values.startAt),
        expected_return_at: toIso(values.returnAt),
        contact: { name: values.contactName.trim(), email: values.contactEmail.trim() },
        notes: values.notes,
      }),
    onSuccess: async () => {
      setValues({ ...empty, planId: null });
      setDone(true);
      await queryClient.invalidateQueries({ queryKey: tripPlansKey });
    },
  });

  const set = <K extends keyof TripFormValues>(key: K, value: TripFormValues[K]) => {
    setDone(false);
    setValues((current) => ({ ...current, [key]: value }));
  };
  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateTrip(values);
    setErrors(found);
    if (Object.keys(found).length === 0) create.mutate();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{t('form.title')}</h2>
      <Callout variant="info" title={t('explanation.title')}>
        {t('explanation.text')}
      </Callout>
      {create.error ? (
        <Callout variant="critical" title={t('errors.createFailed')}>
          {create.error instanceof ApiError && create.error.code === 'network_error'
            ? t('errors.offline')
            : null}
        </Callout>
      ) : null}
      {done ? (
        <p role="status" className="font-medium">
          {t('form.created')}
        </p>
      ) : null}
      {values.planId ? (
        <p>{t('form.savedPlan')}</p>
      ) : (
        <TrailPicker
          selectedId={values.trailId}
          onSelect={(id) => set('trailId', id)}
          error={message(errors.trailId)}
        />
      )}
      <Input
        label={t('form.startAt')}
        type="datetime-local"
        value={values.startAt}
        onChange={(e) => set('startAt', e.target.value)}
        error={message(errors.startAt)}
      />
      <Input
        label={t('form.returnAt')}
        type="datetime-local"
        value={values.returnAt}
        onChange={(e) => set('returnAt', e.target.value)}
        hint={t('form.returnHint')}
        error={message(errors.returnAt)}
      />
      <Input
        label={t('form.contactName')}
        autoComplete="off"
        value={values.contactName}
        onChange={(e) => set('contactName', e.target.value)}
        error={message(errors.contactName)}
      />
      <Input
        label={t('form.contactEmail')}
        type="email"
        autoComplete="off"
        value={values.contactEmail}
        onChange={(e) => set('contactEmail', e.target.value)}
        error={message(errors.contactEmail)}
      />
      <Input
        label={t('form.notes')}
        value={values.notes}
        onChange={(e) => set('notes', e.target.value)}
        error={message(errors.notes)}
      />
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  );
}

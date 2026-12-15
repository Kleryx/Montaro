'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';

import { ApiError } from '@/lib/api';

import { createTripPlan, listTripPlans, tripPlansKey } from './client';
import { DayCalendar } from './DayCalendar';
import {
  composeNotes,
  datePart,
  joinLocal,
  timePart,
  toIso,
  type TripFormValues,
  validateTrip,
  ymd,
} from './form';
import { GearGrid } from './GearGrid';
import { TimeChips } from './TimeChips';
import { TrailCards } from './TrailCards';
import { TrailPicker } from './TrailPicker';

const START_TIMES = ['05:00', '06:00', '07:00', '08:00', '09:00', '10:00'] as const;
const RETURN_TIMES = ['14:00', '16:00', '18:00', '20:00'] as const;
const DAY_MS = 24 * 3_600_000;

/** One step of the form: a title, a switch between cards and typing, and the step itself. */
function Step({
  number,
  title,
  manual,
  onManual,
  children,
}: {
  number: number;
  title: string;
  manual: boolean;
  onManual: (manual: boolean) => void;
  children: ReactNode;
}) {
  const t = useTranslations('trip-plans');
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {number}. {title}
        </h3>
        <button
          type="button"
          aria-pressed={manual}
          onClick={() => onManual(!manual)}
          className="min-h-11 rounded-md px-2 text-sm font-medium underline"
        >
          {manual ? t('form.useCards') : t('form.typeIt')}
        </button>
      </div>
      {children}
    </section>
  );
}

const empty: TripFormValues = {
  planId: null,
  trailId: null,
  startAt: '',
  returnAt: '',
  contactName: '',
  contactEmail: '',
  notes: '',
};

export function TripForm({
  planId,
  trailId,
  trailName,
}: {
  planId?: string | null;
  trailId?: string | null;
  trailName?: string | null;
}) {
  const t = useTranslations('trip-plans');
  const queryClient = useQueryClient();
  const [values, setValues] = useState<TripFormValues>({
    ...empty,
    planId: planId ?? null,
    trailId: planId ? null : (trailId ?? null),
  });
  const [errors, setErrors] = useState<Partial<Record<keyof TripFormValues, string>>>({});
  const [done, setDone] = useState(false);
  const [gear, setGear] = useState<ReadonlySet<string>>(new Set());
  const [chosenTrail, setChosenTrail] = useState<string | null>(trailId ? (trailName ?? null) : null);
  const [manual, setManual] = useState({ trail: false, start: false, ret: false, gear: false });
  const setManualStep = (step: keyof typeof manual) => (on: boolean) =>
    setManual((current) => ({ ...current, [step]: on }));
  const gearT = useTranslations('gear');
  const contacts = useQuery({ queryKey: tripPlansKey, queryFn: ({ signal }) => listTripPlans(signal) });
  const knownContacts = [
    ...new Map(
      (contacts.data?.items ?? []).map((plan) => [plan.contact.email, plan.contact] as const),
    ).values(),
  ].slice(0, 4);

  const gearLine = () =>
    gear.size === 0
      ? ''
      : `${t('form.gearPrefix')}: ${[...gear].map((key) => gearT(`catalog.items.${key}`)).join(', ')}`;

  const create = useMutation({
    mutationFn: () =>
      createTripPlan({
        plan_id: values.planId,
        trail_id: values.trailId,
        start_at: toIso(values.startAt),
        expected_return_at: toIso(values.returnAt),
        contact: { name: values.contactName.trim(), email: values.contactEmail.trim() },
        notes: composeNotes(gearLine(), values.notes),
      }),
    onSuccess: async () => {
      setValues({ ...empty, planId: null });
      setGear(new Set());
      setChosenTrail(null);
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
    const found = validateTrip({ ...values, notes: composeNotes(gearLine(), values.notes) });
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
        <Step
          number={1}
          title={t('form.stepTrail')}
          manual={manual.trail}
          onManual={setManualStep('trail')}
        >
          {chosenTrail ? <p role="status">{t('form.chosenTrail', { name: chosenTrail })}</p> : null}
          {manual.trail ? (
            <TrailPicker
              selectedId={values.trailId}
              onSelect={(id) => {
                setChosenTrail(null);
                set('trailId', id);
              }}
              error={message(errors.trailId)}
            />
          ) : (
            <TrailCards
              selectedId={values.trailId}
              onSelect={(id, name) => {
                setChosenTrail(name);
                set('trailId', id);
              }}
              error={message(errors.trailId)}
            />
          )}
        </Step>
      )}
      <Step
        number={2}
        title={t('form.stepStart')}
        manual={manual.start}
        onManual={setManualStep('start')}
      >
        {manual.start ? (
          <Input
            label={t('form.startAt')}
            type="datetime-local"
            value={values.startAt}
            onChange={(e) => set('startAt', e.target.value)}
            error={message(errors.startAt)}
          />
        ) : (
          <>
            <DayCalendar
              label={t('form.startDay')}
              value={datePart(values.startAt)}
              min={ymd(new Date())}
              onChange={(day) => {
                const time = timePart(values.startAt) || '07:00';
                set('startAt', joinLocal(day, time));
                if (!values.returnAt) set('returnAt', joinLocal(day, '18:00'));
              }}
            />
            <TimeChips
              label={t('form.startTime')}
              options={START_TIMES}
              value={timePart(values.startAt)}
              onChange={(time) => {
                const day = datePart(values.startAt);
                if (day) set('startAt', joinLocal(day, time));
              }}
            />
            {!datePart(values.startAt) ? <p className="text-sm">{t('form.pickDayFirst')}</p> : null}
            {errors.startAt ? (
              <p role="alert" className="text-sm font-semibold text-critical-text">
                {message(errors.startAt)}
              </p>
            ) : null}
          </>
        )}
      </Step>
      <Step
        number={3}
        title={t('form.stepReturn')}
        manual={manual.ret}
        onManual={setManualStep('ret')}
      >
        {manual.ret ? (
          <Input
            label={t('form.returnAt')}
            type="datetime-local"
            value={values.returnAt}
            onChange={(e) => set('returnAt', e.target.value)}
            hint={t('form.returnHint')}
            error={message(errors.returnAt)}
          />
        ) : (
          <>
            <p className="text-sm text-text-muted">{t('form.returnHint')}</p>
            <DayCalendar
              label={t('form.returnDay')}
              value={datePart(values.returnAt)}
              min={datePart(values.startAt) || ymd(new Date())}
              max={
                datePart(values.startAt)
                  ? ymd(new Date(new Date(values.startAt).getTime() + 7 * DAY_MS))
                  : undefined
              }
              onChange={(day) => set('returnAt', joinLocal(day, timePart(values.returnAt) || '18:00'))}
            />
            <TimeChips
              label={t('form.returnTime')}
              options={RETURN_TIMES}
              value={timePart(values.returnAt)}
              onChange={(time) => {
                const day = datePart(values.returnAt) || datePart(values.startAt);
                if (day) set('returnAt', joinLocal(day, time));
              }}
            />
            {errors.returnAt ? (
              <p role="alert" className="text-sm font-semibold text-critical-text">
                {message(errors.returnAt)}
              </p>
            ) : null}
          </>
        )}
      </Step>
      <Step
        number={4}
        title={t('form.stepGear')}
        manual={manual.gear}
        onManual={setManualStep('gear')}
      >
        {manual.gear ? (
          <p className="text-sm text-text-muted">{t('form.gearTypeHint')}</p>
        ) : (
          <>
            <p className="text-sm text-text-muted">{t('form.gearHint')}</p>
            <GearGrid
              selected={gear}
              onToggle={(key) => {
                setDone(false);
                setGear((current) => {
                  const next = new Set(current);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                });
              }}
            />
          </>
        )}
        <Input
          label={t('form.notes')}
          value={values.notes}
          onChange={(e) => set('notes', e.target.value)}
          error={message(errors.notes)}
        />
      </Step>
      <section
        aria-label={t('form.stepContact')}
        className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
      >
        <h3 className="text-lg font-semibold">5. {t('form.stepContact')}</h3>
        {knownContacts.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t('form.knownContacts')}>
            {knownContacts.map((contact) => (
              <li key={contact.email}>
                <button
                  type="button"
                  aria-pressed={
                    values.contactEmail === contact.email && values.contactName === contact.name
                  }
                  onClick={() => {
                    set('contactName', contact.name);
                    set('contactEmail', contact.email);
                  }}
                  className="min-h-11 rounded-xl border-2 border-border bg-surface px-3 text-left text-sm font-medium aria-pressed:border-brand"
                >
                  {contact.name}
                  <span className="block text-xs text-text-muted">{contact.email}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
      </section>
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  );
}

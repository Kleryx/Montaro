'use client';

import { Button, Checkbox, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useMemo, useState } from 'react';

import { usePlannerStore } from '@/features/planner/store';
import { type GearEntry, MAX_GEAR } from '@/features/planner/types';
import { GearGrid } from '@/features/trip-plans/GearGrid';

import { returnBeforeDeparture } from './times';

const NOTES_MAX = 2000;
const GEAR_NAME_MAX = 80;

const entryId = (entry: GearEntry) => ('key' in entry ? entry.key : `+${entry.name}`);

/** Departure and return, with the date, and the notes of the trip. */
function TimesAndNotes() {
  const t = useTranslations('planner-trip');
  const trip = usePlannerStore((state) => state.trip);
  const setTrip = usePlannerStore((state) => state.setTrip);
  const notesId = useId();
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        <Input
          type="datetime-local"
          label={t('departure')}
          value={trip.departure}
          onChange={(event) => setTrip({ departure: event.target.value })}
        />
        <Input
          type="datetime-local"
          label={t('return')}
          value={trip.return}
          min={trip.departure || undefined}
          error={returnBeforeDeparture(trip) ? t('returnError') : undefined}
          onChange={(event) => setTrip({ return: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={notesId} className="text-sm font-medium">
          {t('notes')}
        </label>
        <textarea
          id={notesId}
          value={trip.notes}
          maxLength={NOTES_MAX}
          rows={3}
          placeholder={t('notesPlaceholder')}
          onChange={(event) => setTrip({ notes: event.target.value })}
          className="rounded-md border border-border-strong bg-surface p-3 text-base text-text"
        />
      </div>
    </>
  );
}

/** The gear taken on the trip: chosen from the catalogue or written, then ticked when packed. */
function Gear() {
  const t = useTranslations('planner-trip');
  const tGear = useTranslations('gear');
  const gear = usePlannerStore((state) => state.trip.gear);
  const setTrip = usePlannerStore((state) => state.setTrip);
  const [choosing, setChoosing] = useState(false);
  const [own, setOwn] = useState('');
  const gridId = useId();

  const selected = useMemo(
    () => new Set(gear.flatMap((entry) => ('key' in entry ? [entry.key] : []))),
    [gear],
  );
  const full = gear.length >= MAX_GEAR;
  const packed = gear.filter((entry) => entry.packed).length;
  const set = (next: GearEntry[]) => setTrip({ gear: next });
  const remove = (id: string) => set(gear.filter((entry) => entryId(entry) !== id));

  const toggle = (key: string) => {
    if (selected.has(key)) remove(key);
    else if (!full) set([...gear, { key, packed: false }]);
  };
  const addOwn = (event: FormEvent) => {
    event.preventDefault();
    const name = own.trim().slice(0, GEAR_NAME_MAX);
    if (!name || full) return;
    if (!gear.some((entry) => entryId(entry) === `+${name}`)) set([...gear, { name, packed: false }]);
    setOwn('');
  };
  const nameOf = (entry: GearEntry): string => {
    if (!('key' in entry)) return entry.name;
    const key = `catalog.items.${entry.key}`;
    return tGear.has(key) ? tGear(key) : entry.key;
  };

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{t('gear.title')}</h3>
      {gear.length === 0 ? (
        <p className="text-sm text-text-muted">{t('gear.empty')}</p>
      ) : (
        <>
          <p role="status" className="text-sm text-text-muted">
            {t('gear.progress', { packed, total: gear.length })}
          </p>
          <ul
            aria-label={t('gear.checklist')}
            className="divide-y divide-border rounded-lg border border-border px-3"
          >
            {gear.map((entry) => {
              const id = entryId(entry);
              const name = nameOf(entry);
              return (
                <li key={id} className="flex items-center justify-between gap-2 py-1">
                  <Checkbox
                    label={name}
                    checked={entry.packed}
                    onCheckedChange={(checked) =>
                      set(
                        gear.map((item) =>
                          entryId(item) === id ? { ...item, packed: checked === true } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    className="text-xl leading-none"
                    aria-label={t('gear.removeFor', { name })}
                    title={t('gear.removeFor', { name })}
                    onClick={() => remove(id)}
                  >
                    <span aria-hidden="true">×</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {full ? <p className="text-sm">{t('gear.full', { max: MAX_GEAR })}</p> : null}
      <form onSubmit={addOwn} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label={t('gear.own')}
            value={own}
            maxLength={GEAR_NAME_MAX}
            autoComplete="off"
            onChange={(event) => setOwn(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={own.trim() === '' || full}>
          {t('gear.add')}
        </Button>
      </form>
      <Button
        variant="secondary"
        aria-expanded={choosing}
        aria-controls={gridId}
        onClick={() => setChoosing(!choosing)}
      >
        {choosing ? t('gear.done') : t('gear.choose')}
      </Button>
      <div id={gridId} hidden={!choosing}>
        {choosing ? <GearGrid selected={selected} onToggle={toggle} /> : null}
      </div>
    </div>
  );
}

/** Slot of the planner panel (#1424): when the trip is, the notes and the packing checklist. */
export function PlannerTrip() {
  const t = useTranslations('planner-trip');
  return (
    <section aria-labelledby="planner-trip-title" className="space-y-4">
      <h2 id="planner-trip-title" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <TimesAndNotes />
      <Gear />
      <p className="text-sm text-text-muted">{t('private')}</p>
    </section>
  );
}

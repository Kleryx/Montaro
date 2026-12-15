'use client';

import { Button, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useState } from 'react';

import { createHazard, HAZARD_TYPES, type Hazard, type HazardType } from './api';
import { errorKey, FORM_ERROR_KEYS } from './errors';
import { HazardIcon } from './HazardIcon';
import { type Position, useHazardPick } from './pick';

const COVERAGE = { west: 19.5, south: 43.3, east: 30.5, north: 48.6 };
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TEXT = 500;
/** On a trail page, your position is put on the trail only when you are this close to it. */
const MAX_SNAP_M = 300;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `YYYY-MM-DDTHH:mm` in local time, the value format of `datetime-local`. */
export function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function parseCoordinate(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (normalized === '') return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

type FieldErrors = Partial<Record<'type' | 'location' | 'observedAt' | 'text', string>>;

export interface HazardFormProps {
  /** Called with the saved report after the API accepted it. */
  onSubmitted?: (hazard: Hazard) => void;
  onCancel?: () => void;
  /** A place chosen beforehand, as `[lon, lat]`. */
  initialLocation?: Position | null;
}

/** The report form: type, place (position, map click or coordinates), observation time, text. */
export function HazardForm({ onSubmitted, onCancel, initialLocation = null }: HazardFormProps) {
  const t = useTranslations('hazards');
  const queryClient = useQueryClient();
  const pick = useHazardPick();
  const id = useId();

  const [type, setType] = useState<HazardType | ''>('');
  const [lat, setLat] = useState(initialLocation ? String(initialLocation[1]) : '');
  const [lon, setLon] = useState(initialLocation ? String(initialLocation[0]) : '');
  const [observedAt, setObservedAt] = useState(() => toLocalInput(new Date()));
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // With a map beside the form (see `HazardMapPicker`), choosing on it is on while the form is
  // open (#1301): a click puts the pin, another click or a drag moves it.
  const setPicking = pick?.setPicking;
  useEffect(() => {
    if (!setPicking) return;
    setPicking(true);
    return () => setPicking(false);
  }, [setPicking]);

  // The pin shows the icon of the chosen type.
  const setPickType = pick?.setType;
  useEffect(() => {
    setPickType?.(type === '' ? null : type);
  }, [setPickType, type]);

  // A place put on the map fills the coordinates.
  const picked = pick?.location ?? null;
  useEffect(() => {
    if (!picked) return;
    setLon(String(Number(picked[0].toFixed(5))));
    setLat(String(Number(picked[1].toFixed(5))));
    setLocationError(null);
  }, [picked]);

  // A place set here (the person's position, typed coordinates) moves the pin on the map.
  const latNumber = parseCoordinate(lat);
  const lonNumber = parseCoordinate(lon);
  const setPickLocation = pick?.setLocation;
  useEffect(() => {
    if (!setPickLocation || latNumber === null || lonNumber === null) return;
    const [pickedLon, pickedLat] = picked ?? [];
    if (
      pickedLon !== undefined &&
      pickedLat !== undefined &&
      Math.abs(pickedLon - lonNumber) < 1e-6 &&
      Math.abs(pickedLat - latNumber) < 1e-6
    ) {
      return;
    }
    setPickLocation([lonNumber, latNumber]);
    // `picked` is read, not followed: this only answers changes made in the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPickLocation, latNumber, lonNumber]);

  const snap = pick?.snap ?? null;

  const mutation = useMutation({
    mutationFn: createHazard,
    onSuccess: (hazard) => {
      setSent(true);
      void queryClient.invalidateQueries({ queryKey: ['hazards'] });
      onSubmitted?.(hazard);
    },
  });

  function locate() {
    setLocationError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError(t('form.errors.geolocationUnsupported'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        let place: Position = [position.coords.longitude, position.coords.latitude];
        // On a trail page the report sits on the trail: the closest point of it, when you are near.
        if (snap) {
          const snapped = snap(place);
          if (!snapped || snapped.distanceM > MAX_SNAP_M) {
            setLocationError(
              t('form.errors.farFromTrail', {
                distance: snapped ? Math.round(snapped.distanceM / 100) / 10 : 0,
              }),
            );
            return;
          }
          place = snapped.point;
        }
        setLon(String(Number(place[0].toFixed(5))));
        setLat(String(Number(place[1].toFixed(5))));
      },
      () => {
        setLocating(false);
        setLocationError(t('form.errors.geolocationDenied'));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  }

  function validate(): { input: Parameters<typeof createHazard>[0] } | null {
    const next: FieldErrors = {};
    if (type === '') next.type = t('form.errors.type');
    const latitude = parseCoordinate(lat);
    const longitude = parseCoordinate(lon);
    if (latitude === null || longitude === null) {
      next.location = t('form.errors.location');
    } else if (
      longitude < COVERAGE.west ||
      longitude > COVERAGE.east ||
      latitude < COVERAGE.south ||
      latitude > COVERAGE.north
    ) {
      next.location = t('form.errors.coverage');
    }
    const observed = new Date(observedAt);
    const now = Date.now();
    if (
      observedAt === '' ||
      Number.isNaN(observed.getTime()) ||
      observed.getTime() > now ||
      observed.getTime() < now - MAX_AGE_MS
    ) {
      next.observedAt = t('form.errors.observedAt');
    }
    const trimmed = text.trim();
    if (trimmed === '' || text.length > MAX_TEXT) next.text = t('form.errors.text');
    setErrors(next);
    if (Object.keys(next).length > 0 || type === '' || latitude === null || longitude === null) {
      return null;
    }
    return {
      input: {
        type,
        geometry: { type: 'Point', coordinates: [longitude, latitude] },
        observed_at: observed.toISOString(),
        text: trimmed,
        photo_ids: [],
      },
    };
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mutation.isPending) return;
    setSent(false);
    const valid = validate();
    if (valid) mutation.mutate(valid.input);
  }

  const submitError = mutation.isError
    ? t(`form.errors.${errorKey(mutation.error, FORM_ERROR_KEYS)}`)
    : null;
  const chosen = latNumber !== null && lonNumber !== null;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id={`${id}-title`} className="text-lg font-semibold">
        {t('form.title')}
      </h3>
      <p className="text-sm text-text-muted">{t('form.intro')}</p>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={errors.type ? `${id}-type-err` : undefined}
      >
        <legend className="mb-1 font-medium">{t('form.type')}</legend>
        {/* One card per type, with the big coloured icon of the map (#1295). The radio stays the
            real control: the card is its label, and the chosen one gets a thick border and a tick. */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
          {HAZARD_TYPES.map((value) => (
            <label
              key={value}
              className="group relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-border bg-surface px-2 py-3 text-center text-sm font-medium transition-[border-color,background-color,transform] duration-150 hover:border-border-strong hover:bg-surface-muted motion-safe:active:scale-[0.98] has-[:checked]:border-brand has-[:checked]:bg-surface-muted has-[:checked]:shadow-card has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name={`${id}-type`}
                value={value}
                checked={type === value}
                onChange={() => setType(value)}
                className="peer sr-only"
              />
              <HazardIcon
                type={value}
                size={44}
                className="transition-transform duration-150 motion-safe:group-hover:scale-105"
              />
              <span className="leading-tight [overflow-wrap:anywhere] hyphens-auto">{t(`types.${value}`)}</span>
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 hidden size-5 items-center justify-center rounded-full bg-brand text-on-brand peer-checked:flex"
              >
                <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </label>
          ))}
        </div>
        {errors.type ? (
          <p id={`${id}-type-err`} role="alert" className="text-sm text-critical-text">
            {errors.type}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">{t('form.location')}</legend>
        <p className="text-sm text-text-muted">
          {snap
            ? t('form.locationHintTrail')
            : pick
              ? t('form.locationHintMap')
              : t('form.locationHint')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={locate} disabled={locating}>
            {locating ? t('form.locating') : t('form.useMyPosition')}
          </Button>
        </div>
        {!chosen && pick ? (
          <p role="status" className="text-sm font-medium">
            {snap ? t('form.pickingOnTrail') : t('form.pickingOnMap')}
          </p>
        ) : null}
        {/* Coordinates only as a fallback, out of the way; on a trail page the place is always on
            the trail, so they are not offered there. */}
        {snap ? null : (
          <details className="group rounded-md border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">
              {t('form.manualCoordinates')}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Input
                label={t('form.latitude')}
                inputMode="decimal"
                value={lat}
                onChange={(event) => setLat(event.target.value)}
              />
              <Input
                label={t('form.longitude')}
                inputMode="decimal"
                value={lon}
                onChange={(event) => setLon(event.target.value)}
              />
            </div>
          </details>
        )}
        {chosen && !errors.location ? (
          <p className="text-sm text-text-muted">
            {t('form.locationSet', { lat: lat.trim(), lon: lon.trim() })}
          </p>
        ) : null}
        {locationError ? (
          <p role="alert" className="text-sm text-critical-text">
            {locationError}
          </p>
        ) : null}
        {errors.location ? (
          <p role="alert" className="text-sm text-critical-text">
            {errors.location}
          </p>
        ) : null}
      </fieldset>

      <Input
        type="datetime-local"
        label={t('form.observedAt')}
        value={observedAt}
        max={toLocalInput(new Date())}
        onChange={(event) => setObservedAt(event.target.value)}
        error={errors.observedAt}
      />

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-text`} className="font-medium">
          {t('form.text')}
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          rows={4}
          maxLength={MAX_TEXT}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={errors.text ? true : undefined}
          aria-describedby={`${id}-text-help${errors.text ? ` ${id}-text-err` : ''}`}
          className="min-h-11 rounded-md border border-border-strong bg-surface p-3 text-base"
        />
        <p id={`${id}-text-help`} className="text-sm text-text-muted">
          {t('form.textHelp')} {t('form.textCount', { count: text.length })}
        </p>
        {errors.text ? (
          <p id={`${id}-text-err`} role="alert" className="text-sm text-critical-text">
            {errors.text}
          </p>
        ) : null}
      </div>

      <p className="text-sm font-medium">{t('unverified')}</p>

      {submitError ? (
        <p role="alert" className="font-medium text-critical-text">
          {submitError}
        </p>
      ) : null}
      {sent ? (
        <p role="status" className="font-medium">
          {t('form.success')}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('form.submitting') : t('form.submit')}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('form.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

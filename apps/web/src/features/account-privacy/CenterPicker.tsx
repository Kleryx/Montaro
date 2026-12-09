'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { CenterMap } from './CenterMap';
import { type FormErrors, parseCoordinate } from './form';

export interface CenterValue {
  lat: string;
  lon: string;
}

/**
 * Picks the center of a zone with a click on the map, the coordinates or the device location.
 * The coordinate fields stay as the keyboard and screen-reader path.
 */
export function CenterPicker({
  value,
  onChange,
  errors,
  radius,
}: {
  value: CenterValue;
  onChange: (next: CenterValue) => void;
  errors: FormErrors;
  radius: number;
}) {
  const lat = parseCoordinate(value.lat, -90, 90);
  const lon = parseCoordinate(value.lon, -180, 180);
  const center = lat === null || lon === null ? null : { lat, lon };

  const t = useTranslations('account-privacy');
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function useMyLocation() {
    setProblem(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setProblem(t('center.unsupported'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onChange({
          lat: position.coords.latitude.toFixed(5),
          lon: position.coords.longitude.toFixed(5),
        });
      },
      (failure) => {
        setLocating(false);
        setProblem(failure.code === 1 ? t('center.denied') : t('center.failed'));
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">{t('center.title')}</legend>
      <p className="text-sm text-text-muted">{t('center.hint')}</p>
      <CenterMap
        center={center}
        radius={radius}
        onPick={(point) =>
          onChange({ lat: point.lat.toFixed(5), lon: point.lon.toFixed(5) })
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={t('center.lat')}
          inputMode="decimal"
          autoComplete="off"
          value={value.lat}
          onChange={(event) => onChange({ ...value, lat: event.target.value })}
          error={errors.lat ? t(`form.errors.${errors.lat}`) : undefined}
        />
        <Input
          label={t('center.lon')}
          inputMode="decimal"
          autoComplete="off"
          value={value.lon}
          onChange={(event) => onChange({ ...value, lon: event.target.value })}
          error={errors.lon ? t(`form.errors.${errors.lon}`) : undefined}
        />
      </div>
      <Button
        type="button"
        variant="secondary"
        className="self-start"
        onClick={useMyLocation}
        disabled={locating}
      >
        {locating ? t('center.locating') : t('center.useMyLocation')}
      </Button>
      <p role="status" className="text-sm">
        {problem}
      </p>
    </fieldset>
  );
}

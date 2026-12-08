'use client';

import { Button, Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';

import { sampleUniform } from '@/features/planner-gpx/geometry';
import { usePlannerStore } from '@/features/planner/store';
import { ApiError } from '@/lib/api';

import { fetchLoop, type LoopResponse } from './api';

/** Most points a generated loop puts in the planner (they stay editable). */
export const MAX_LOOP_POINTS = 20;
const MIN_KM = 3;
const MAX_KM = 40;
const DEFAULT_KM = 10;

type StartSource = 'first' | 'position';
type LoopError =
  | 'noLoop'
  | 'notConfigured'
  | 'unavailable'
  | 'startFar'
  | 'positionDenied'
  | 'positionUnavailable'
  | 'failed';

interface Start {
  lon: number;
  lat: number;
}

/** The `planner-loop.errors.*` message of a failed request. */
export function loopErrorKey(error: unknown): LoopError {
  if (error instanceof ApiError) {
    if (error.code === 'no_loop_found') return 'noLoop';
    if (error.code === 'provider_not_configured') return 'notConfigured';
    if (error.code === 'waypoint_not_snappable') return 'startFar';
    if (error.code === 'routing_unavailable' || error.code === 'network_error') {
      return 'unavailable';
    }
  }
  return 'failed';
}

class PositionError extends Error {
  constructor(readonly key: 'positionDenied' | 'positionUnavailable') {
    super(key);
  }
}

function currentPosition(): Promise<Start> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new PositionError('positionUnavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lon: position.coords.longitude, lat: position.coords.latitude }),
      (failure) =>
        reject(
          new PositionError(
            failure.code === failure.PERMISSION_DENIED ? 'positionDenied' : 'positionUnavailable',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

/**
 * Planner panel slot: generates a loop of the wanted length from a start point and loads it in the
 * planner as an editable route of at most 20 points. The loop is an automatic proposal, to be
 * checked by the hiker, never a recommendation.
 */
export function PlannerLoop() {
  const t = useTranslations('planner-loop');
  const format = useFormatter();
  const headingId = useId();
  const radioName = useId();
  const sliderId = useId();
  const firstPoint = usePlannerStore((state) => state.waypoints[0] ?? null);
  const [km, setKm] = useState(DEFAULT_KM);
  const [source, setSource] = useState<StartSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoopError | null>(null);
  const [result, setResult] = useState<LoopResponse | null>(null);
  /** What the last generation used: "Altă variantă" repeats it with the next seed. */
  const last = useRef<{ start: Start; length: number; seed: number } | null>(null);

  const effective: StartSource = source ?? (firstPoint ? 'first' : 'position');
  const useFirst = effective === 'first' && firstPoint !== null;

  async function run(start: Start | null, length: number, seed: number) {
    setBusy(true);
    setError(null);
    try {
      const origin = start ?? (useFirst && firstPoint ? firstPoint : await currentPosition());
      const profile = usePlannerStore.getState().profile;
      const answer = await fetchLoop({
        start: { lon: origin.lon, lat: origin.lat },
        target_length_m: length,
        profile,
        seed,
      });
      const points = sampleUniform(answer.geometry.coordinates, MAX_LOOP_POINTS).map(
        (position) => ({
          lon: position[0] ?? 0,
          lat: position[1] ?? 0,
        }),
      );
      usePlannerStore.getState().loadPlan({
        name: t('planName', { km: format.number(length / 1000, { maximumFractionDigits: 1 }) }),
        waypoints: points,
        geometry: null,
        profile,
      });
      last.current = { start: { lon: origin.lon, lat: origin.lat }, length, seed };
      setResult(answer);
    } catch (failure) {
      setError(failure instanceof PositionError ? failure.key : loopErrorKey(failure));
    } finally {
      setBusy(false);
    }
  }

  const generate = () => void run(null, Math.round(km * 1000), 0);
  const another = () => {
    if (last.current) void run(last.current.start, last.current.length, last.current.seed + 1);
  };

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('heading')}
      </h2>
      <div className="space-y-1">
        <div className="flex justify-between text-sm">
          <label htmlFor={sliderId} className="font-medium">
            {t('length.label')}
          </label>
          <output htmlFor={sliderId} className="tabular-nums text-text-muted">
            {t('length.value', { km })}
          </output>
        </div>
        <input
          id={sliderId}
          type="range"
          min={MIN_KM}
          max={MAX_KM}
          step={1}
          value={km}
          disabled={busy}
          aria-valuetext={t('length.value', { km })}
          className="h-11 w-full accent-brand"
          onChange={(event) => setKm(Number(event.target.value))}
        />
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t('start.legend')}</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="radio"
            name={radioName}
            className="size-5"
            checked={effective === 'first'}
            disabled={busy || firstPoint === null}
            onChange={() => setSource('first')}
          />
          <span>{t('start.first')}</span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="radio"
            name={radioName}
            className="size-5"
            checked={effective === 'position'}
            disabled={busy}
            onChange={() => setSource('position')}
          />
          <span>{t('start.position')}</span>
        </label>
        {firstPoint === null ? (
          <p className="text-sm text-text-muted">{t('start.noPoint')}</p>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={generate}>
          {busy ? t('working') : t('generate')}
        </Button>
        <Button variant="secondary" disabled={busy || last.current === null} onClick={another}>
          {t('another')}
        </Button>
      </div>
      {busy ? <p role="status">{t('working')}</p> : null}
      {error ? <Callout variant="critical" title={t(`errors.${error}`)} /> : null}
      {result && !error ? (
        <div className="space-y-1" role="status">
          <p>
            {t('result', {
              km: format.number(result.stats.length_m / 1000, { maximumFractionDigits: 1 }),
              pct: format.number(result.loop_length_deviation_pct, { maximumFractionDigits: 1 }),
            })}
          </p>
          <p className="text-sm text-text-muted">{t('disclaimer')}</p>
        </div>
      ) : null}
    </section>
  );
}

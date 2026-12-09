/** One navigation: start (permissions, optional recording), live progress from positions, finish and summary. */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  locationService,
  requestRecordingPermissions,
  type LocationSample,
  type PermissionOutcome,
  type ServiceNotification,
} from '@/features/location';
import { ActivityPayloadError, getRecorder } from '@/features/recording';
import { MAX_ACCURACY_M } from '@/features/recording/stats';
import { useRecorder } from '@/features/recording/useRecorder';

import { projectOnRoute } from './geometry';
import { ascentBetween } from './profile';
import { computeProgress, type NavProgress } from './progress';
import type { NavigationTarget } from './source';

export type Phase = 'ready' | 'navigating' | 'finished';

export type SessionErrorCode =
  | 'location_failed'
  | 'location_error'
  | 'storage_failed'
  | 'recorder_busy'
  | 'keep_awake_failed'
  | 'save_failed'
  | 'too_few_points';

export interface Summary {
  distanceM: number;
  /** Moving time when recorded; otherwise the time since the start. `null` when unknown. */
  durationMs: number | null;
  ascentM: number | null;
  recorded: boolean;
  /** Id of the activity saved on the phone (it is sent when there is a connection). */
  activityId: string | null;
  saveError: SessionErrorCode | null;
}

export interface NavigationOptions {
  keepAwake: boolean;
  record: boolean;
}

type Denied = Extract<PermissionOutcome, { status: 'denied' }>;

export interface NavigationSession {
  phase: Phase;
  options: NavigationOptions;
  setOption(key: keyof NavigationOptions, value: boolean): void;
  progress: NavProgress | null;
  /** The last accepted position; `null` before the first fix. */
  position: LocationSample | null;
  error: SessionErrorCode | null;
  denied: Denied | null;
  summary: Summary | null;
  /** Epoch milliseconds when navigation started. */
  startedAt: number | null;
  paused: boolean;
  start(): Promise<void>;
  finish(): Promise<void>;
  reportError(code: SessionErrorCode): void;
}

export function useNavigationSession(
  target: NavigationTarget,
  input: { notification: ServiceNotification; activityName: string },
): NavigationSession {
  const { recorder, snapshot } = useRecorder();
  const [phase, setPhase] = useState<Phase>('ready');
  const [options, setOptions] = useState<NavigationOptions>({ keepAwake: false, record: true });
  const [progress, setProgress] = useState<NavProgress | null>(null);
  const [position, setPosition] = useState<LocationSample | null>(null);
  const [error, setError] = useState<SessionErrorCode | null>(null);
  const [denied, setDenied] = useState<Denied | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const alongRef = useRef<number | null>(null);
  const maxAlongRef = useRef(0);
  const ownsLocation = useRef(false);
  const recording = useRef(false);

  const setOption = useCallback((key: keyof NavigationOptions, value: boolean) => {
    setOptions((previous) => ({ ...previous, [key]: value }));
  }, []);

  const start = useCallback(async (): Promise<void> => {
    setError(null);
    setDenied(null);
    if (options.record) {
      const status = getRecorder().getSnapshot().machine.status;
      if (status === 'idle') {
        const result = await recorder.start('hiking', input.notification);
        if (result.status === 'denied') {
          setDenied(result);
          return;
        }
        if (result.status === 'error') {
          setError(result.code === 'location_failed' ? 'location_failed' : 'storage_failed');
          return;
        }
      } else if (status !== 'recording' && status !== 'paused') {
        // An unfinished recording must be settled in the Record tab first.
        setError('recorder_busy');
        return;
      }
      recording.current = true;
    } else {
      const permission = await requestRecordingPermissions();
      if (permission.status === 'denied') {
        setDenied(permission);
        return;
      }
      try {
        await locationService.start('normal', input.notification);
      } catch {
        setError('location_failed');
        return;
      }
      ownsLocation.current = true;
      recording.current = false;
    }
    alongRef.current = null;
    maxAlongRef.current = 0;
    setProgress(null);
    setPosition(null);
    setSummary(null);
    setStartedAt(Date.now());
    setPhase('navigating');
  }, [options.record, recorder, input.notification]);

  // Positions -> projection on the route (window around the previous progress) -> progress.
  useEffect(() => {
    if (phase !== 'navigating') return undefined;
    const offSamples = locationService.subscribe((samples) => {
      let latest: NavProgress | null = null;
      let latestSample: LocationSample | null = null;
      for (const sample of samples) {
        if (sample.accuracy !== null && sample.accuracy > MAX_ACCURACY_M) continue;
        const projection = projectOnRoute(target.route, sample.lon, sample.lat, alongRef.current);
        if (projection === null) continue;
        alongRef.current = projection.alongM;
        maxAlongRef.current = Math.max(maxAlongRef.current, projection.alongM);
        latestSample = sample;
        latest = computeProgress({
          route: target.route,
          profile: target.profile,
          durationS: target.durationS,
          projection,
          nowMs: Date.now(),
          altitudeM: sample.ele,
        });
      }
      if (latest !== null && latestSample !== null) {
        setProgress(latest);
        setPosition(latestSample);
      }
    });
    const offErrors = locationService.subscribeErrors(() => setError('location_error'));
    return () => {
      offSamples();
      offErrors();
    };
  }, [phase, target]);

  const finish = useCallback(async (): Promise<void> => {
    if (phase !== 'navigating') return;
    const covered = maxAlongRef.current;
    if (recording.current) {
      await recorder.finish();
      const machine = getRecorder().getSnapshot().machine;
      const { stats, clientId } = machine;
      let saveError: SessionErrorCode | null = null;
      let activityId: string | null = null;
      try {
        recorder.save({
          name: input.activityName.slice(0, 120),
          type: 'hiking',
          visibility: 'private',
          planId: target.kind === 'plan' ? target.id : null,
          trailId: target.kind === 'trail' ? target.id : null,
        });
        activityId = clientId;
      } catch (caught) {
        saveError =
          caught instanceof ActivityPayloadError && caught.code === 'too_few_points'
            ? 'too_few_points'
            : 'save_failed';
      }
      setSummary({
        distanceM: stats.distanceM,
        durationMs: stats.movingMs,
        ascentM: stats.ascentM,
        recorded: true,
        activityId,
        saveError,
      });
    } else {
      if (ownsLocation.current) {
        await locationService.stop().catch(() => undefined);
        ownsLocation.current = false;
      }
      setSummary({
        distanceM: covered,
        durationMs: startedAt === null ? null : Date.now() - startedAt,
        ascentM: ascentBetween(target.profile, target.route.totalM, 0, covered),
        recorded: false,
        activityId: null,
        saveError: null,
      });
    }
    recording.current = false;
    setPhase('finished');
  }, [phase, recorder, input.activityName, target, startedAt]);

  // Leaving the screen stops a position service that only navigation started; a recording keeps going.
  useEffect(
    () => () => {
      if (ownsLocation.current) void locationService.stop().catch(() => undefined);
    },
    [],
  );

  return {
    phase,
    options,
    setOption,
    progress,
    position,
    error,
    denied,
    summary,
    startedAt,
    paused: snapshot.machine.status === 'paused',
    start,
    finish,
    reportError: setError,
  };
}

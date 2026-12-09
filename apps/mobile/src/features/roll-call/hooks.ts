import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';

import { locationService, openLocationSettings, requestRecordingPermissions } from '../location';
import { fetchGroup, fetchGroups } from './api';
import { makeNotifier, notificationsAllowed, type ProximityNotifier } from './proximity';
import type { Checkpoint, Group } from './schemas';
import { loadGroup, loadGroups, removeGroup, saveGroup, saveGroups } from './store';

export type LoadSource = 'loading' | 'network' | 'device';
export type LoadError = 'unauthorized' | 'not_a_member' | 'not_found' | 'failed';

export function loadErrorOf(error: unknown): LoadError {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (error.status === 403) return 'not_a_member';
    if (error.status === 404) return 'not_found';
  }
  return 'failed';
}

export interface Loaded<T> {
  data: T;
  source: LoadSource;
  error: LoadError | null;
  refresh(): void;
}

/**
 * The saved copy shows first; then the server is asked. When it cannot be reached the saved copy
 * stays and `source` says `device`, so old data is never presented as fresh.
 */
export function useGroups(): Loaded<Group[]> {
  const [data, setData] = useState<Group[]>([]);
  const [source, setSource] = useState<LoadSource>('loading');
  const [error, setError] = useState<LoadError | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = await loadGroups();
      if (!alive) return;
      setData(saved);
      try {
        const fresh = await fetchGroups();
        if (!alive) return;
        setData(fresh);
        setSource('network');
        setError(null);
        await saveGroups(fresh);
      } catch (cause) {
        if (!alive) return;
        setSource('device');
        setError(loadErrorOf(cause));
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick]);

  return { data, source, error, refresh: () => setTick((n) => n + 1) };
}

export function useGroup(id: string): Loaded<Group | null> {
  const [data, setData] = useState<Group | null>(null);
  const [source, setSource] = useState<LoadSource>('loading');
  const [error, setError] = useState<LoadError | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = await loadGroup(id);
      if (!alive) return;
      if (saved) setData(saved);
      try {
        const fresh = await fetchGroup(id);
        if (!alive) return;
        setData(fresh);
        setSource('network');
        setError(null);
        await saveGroup(fresh);
      } catch (cause) {
        if (!alive) return;
        const code = loadErrorOf(cause);
        if (code === 'not_a_member' || code === 'not_found') {
          // The user is no longer in this group: the saved copy goes too.
          setData(null);
          await removeGroup(id);
        }
        setSource('device');
        setError(code);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, tick]);

  return { data, source, error, refresh: () => setTick((n) => n + 1) };
}

export type ProximityState = 'off' | 'on' | 'notifications_off' | 'location_denied' | 'failed';

/**
 * Local notification near a checkpoint. Positions of the shared location service are compared on
 * the phone only; nothing is sent. Following starts only when the user asks for it.
 */
export function useProximityAlerts(
  group: Group | null,
  title: (name: string) => string,
  serviceNotification: { title: string; body: string },
): { state: ProximityState; start(): Promise<void>; stop(): Promise<void>; openSettings(): void } {
  const [state, setState] = useState<ProximityState>('off');
  const startedByUs = useRef(false);
  const checkpoints = useRef<Checkpoint[]>([]);
  const notifier = useRef<ProximityNotifier | null>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const groupId = group?.id ?? null;
  checkpoints.current = group?.checkpoints ?? [];

  useEffect(() => {
    if (groupId === null) return undefined;
    const current = makeNotifier(groupId, (name) => titleRef.current(name));
    notifier.current = current;
    const unsubscribe = locationService.subscribe((samples) => {
      const last = samples[samples.length - 1];
      if (!last) return;
      void current.handle(last, checkpoints.current).catch(() => undefined);
    });
    return unsubscribe;
  }, [groupId]);

  useEffect(() => {
    void locationService
      .isRunning()
      .then((running) => running && setState((s) => (s === 'off' ? 'on' : s)))
      .catch(() => undefined);
  }, []);

  const start = useCallback(async () => {
    try {
      if (!(await notificationsAllowed())) {
        setState('notifications_off');
        return;
      }
      const permission = await requestRecordingPermissions();
      if (permission.status !== 'granted') {
        setState('location_denied');
        return;
      }
      if (!(await locationService.isRunning())) {
        await locationService.start('battery_saver', serviceNotification);
        startedByUs.current = true;
      }
      setState('on');
    } catch {
      setState('failed');
    }
  }, [serviceNotification]);

  const stop = useCallback(async () => {
    try {
      // A recording that was already running is never stopped from here.
      if (startedByUs.current) await locationService.stop();
      startedByUs.current = false;
      setState('off');
    } catch {
      setState('failed');
    }
  }, []);

  return { state, start, stop, openSettings: () => void openLocationSettings() };
}

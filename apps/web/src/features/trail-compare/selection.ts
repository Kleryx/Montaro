import { useMemo, useSyncExternalStore } from 'react';

/** The most trails that can be compared at once. */
export const MAX_COMPARE = 3;
export const MIN_COMPARE = 2;
export const STORAGE_KEY = 'montaro.compare';

type Listener = () => void;
const listeners = new Set<Listener>();
let limitNotice = false;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readRaw(): string {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function parse(raw: string): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const slugs = value.filter((item): item is string => typeof item === 'string' && item !== '');
    return [...new Set(slugs)].slice(0, MAX_COMPARE);
  } catch {
    return [];
  }
}

/** Where the selection lives when sessionStorage is unavailable (private mode, blocked). */
let fallback: string | null = null;

function snapshot(): string {
  return fallback ?? readRaw();
}

function write(slugs: string[]) {
  const raw = slugs.length > 0 ? JSON.stringify(slugs) : '';
  try {
    if (raw) window.sessionStorage.setItem(STORAGE_KEY, raw);
    else window.sessionStorage.removeItem(STORAGE_KEY);
    fallback = null;
  } catch {
    fallback = raw;
  }
  emit();
}

export type ToggleResult = 'added' | 'removed' | 'limit';

/** Adds or removes `slug`. A fourth trail is refused, and the notice flag is raised. */
export function toggleCompare(slug: string): ToggleResult {
  const current = parse(snapshot());
  if (current.includes(slug)) {
    limitNotice = false;
    write(current.filter((item) => item !== slug));
    return 'removed';
  }
  if (current.length >= MAX_COMPARE) {
    limitNotice = true;
    emit();
    return 'limit';
  }
  limitNotice = false;
  write([...current, slug]);
  return 'added';
}

/** Replaces the selection, e.g. after a trail was added or removed on `/compare`. */
export function setCompare(slugs: string[]) {
  limitNotice = false;
  write([...new Set(slugs)].slice(0, MAX_COMPARE));
}

export function clearCompare() {
  setCompare([]);
}

/** The slugs chosen for comparison in this browser tab, in the order they were added. */
export function useCompareSelection(): string[] {
  const raw = useSyncExternalStore(subscribe, snapshot, () => '');
  return useMemo(() => parse(raw), [raw]);
}

/** True after a fourth trail was refused, until the selection changes. */
export function useLimitNotice(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => limitNotice,
    () => false,
  );
}

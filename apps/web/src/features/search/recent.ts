export const RECENT_KEY = 'montaro.search.recent';
export const MAX_RECENT = 8;

/** The last searches, newest first. Storage can be missing or blocked, so every access is guarded. */
export function loadRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function addRecent(text: string): string[] {
  const value = text.trim();
  const current = loadRecent();
  if (!value) return current;
  const next = [value, ...current.filter((v) => v.toLowerCase() !== value.toLowerCase())].slice(
    0,
    MAX_RECENT,
  );
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the list just is not kept.
  }
  return next;
}

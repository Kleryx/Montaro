/** Ticks per trail in `localStorage`, forgotten 24 h after the first tick. */

export const RESET_MS = 24 * 60 * 60 * 1000;

export const storageKey = (slug: string) => `montaro.predeparture.${slug}`;

interface Stored {
  checked: string[];
  startedAt: number;
}

export function loadChecked(slug: string, now: number = Date.now()): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey(slug));
    if (!raw) return [];
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (
      !Array.isArray(stored.checked) ||
      typeof stored.startedAt !== 'number' ||
      now - stored.startedAt >= RESET_MS
    ) {
      window.localStorage.removeItem(storageKey(slug));
      return [];
    }
    return stored.checked.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function saveChecked(slug: string, checked: string[], now: number = Date.now()): void {
  try {
    const key = storageKey(slug);
    if (checked.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    let startedAt = now;
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const previous = JSON.parse(raw) as Partial<Stored>;
      if (typeof previous.startedAt === 'number' && now - previous.startedAt < RESET_MS) {
        startedAt = previous.startedAt;
      }
    }
    window.localStorage.setItem(key, JSON.stringify({ checked, startedAt }));
  } catch {
    /* storage unavailable (private mode, quota): the ticks just last for this visit */
  }
}

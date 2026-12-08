export const LAYERS_STORAGE_KEY = 'montaro.map.layers';

/** Switch id → shown. A missing id means shown. */
export type LayerChoices = Record<string, boolean>;

/** The saved choices; an unreadable or invalid value (or no storage at all) gives no choices. */
export function readChoices(): LayerChoices {
  try {
    const raw = window.localStorage.getItem(LAYERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const choices: LayerChoices = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') choices[id] = value;
    }
    return choices;
  } catch {
    return {};
  }
}

/** Saves the choices; private browsing or a full quota only means they are not kept. */
export function writeChoices(choices: LayerChoices): void {
  try {
    window.localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Not persisted; the choices still apply to this visit.
  }
}

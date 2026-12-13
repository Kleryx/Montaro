import { announceBasemap, BASEMAP_STORAGE_KEY } from '@/features/map';
import { BASEMAPS, type Basemap } from './groups';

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

/**
 * The saved base map. Before #711 the satellite was a switch that kept the names over the image,
 * so a saved `satellite: true` becomes the hybrid map.
 */
export function readBasemap(): Basemap {
  try {
    const raw = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
    // The image alone is no longer offered: a saved `satellite` becomes the image with names.
    if (raw === 'satellite') return 'hybrid';
    if (raw && (BASEMAPS as readonly string[]).includes(raw)) return raw as Basemap;
    return readChoices().satellite === true ? 'hybrid' : 'map';
  } catch {
    return 'map';
  }
}

/** Saves the base map; without storage it only applies to this visit. */
export function writeBasemap(basemap: Basemap): void {
  try {
    window.localStorage.setItem(BASEMAP_STORAGE_KEY, basemap);
  } catch {
    // Not persisted.
  }
  // The map style follows the winter choice (`useMapStyleTheme`).
  announceBasemap();
}

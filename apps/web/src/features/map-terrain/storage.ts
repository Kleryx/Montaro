/** `localStorage` key of the 3D preference. */
export const TERRAIN_STORAGE_KEY = 'montaro.map.3d';

/** Reads the saved preference; storage can be blocked, so any failure means „off”. */
export function readTerrainPreference(): boolean {
  try {
    return window.localStorage.getItem(TERRAIN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeTerrainPreference(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(TERRAIN_STORAGE_KEY, '1');
    else window.localStorage.removeItem(TERRAIN_STORAGE_KEY);
  } catch {
    // The preference is only a convenience; the map keeps working without it.
  }
}

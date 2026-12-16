/** `localStorage` key of the 3D preference. */
export const TERRAIN_STORAGE_KEY = 'montaro.map.3d';

/** Reads the saved preference; storage can be blocked, so any failure means „off”. */
export function readTerrainPreference(): boolean {
  try {
    // `?3d=1` opens the map straight in 3D: the phone app's 3D button links here, since the
    // native map can't raise the terrain yet.
    if (new URLSearchParams(window.location.search).get('3d') === '1') {
      writeTerrainPreference(true);
      return true;
    }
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

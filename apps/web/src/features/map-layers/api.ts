import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import type { Basemap } from './groups';
import type { LayerChoices } from './storage';

const preferencesSchema = z.object({
  basemap: z.enum(['map', 'winter', 'hybrid']).nullable(),
  layers: z.record(z.string(), z.boolean()),
});

export type MapPreferences = { basemap: Basemap | null; layers: LayerChoices };

/** The map settings saved on the account of the logged-in user. */
export function fetchMapPreferences(signal?: AbortSignal): Promise<MapPreferences> {
  return apiFetch('/api/v1/me/map-preferences', { schema: preferencesSchema, signal });
}

export function saveMapPreferences(preferences: MapPreferences): Promise<MapPreferences> {
  // Only the switches the API accepts: lower-case ids, optionally `group:item`.
  const layers = Object.fromEntries(
    Object.entries(preferences.layers).filter(([id]) => /^[a-z_]{1,40}(:[a-z_]{1,40})?$/.test(id)),
  );
  const basemap = preferences.basemap === 'satellite' ? 'hybrid' : preferences.basemap;
  return apiFetch('/api/v1/me/map-preferences', {
    method: 'PUT',
    body: { basemap, layers },
    schema: preferencesSchema,
  });
}

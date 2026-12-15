import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import type { Basemap } from './groups';
import type { LayerChoices } from './storage';

const hiddenSchema = z.object({
  shapes: z.array(z.string()),
  colors: z.array(z.string()),
  poi: z.array(z.string()),
});

export type HiddenSymbolsSaved = z.infer<typeof hiddenSchema>;

const preferencesSchema = z.object({
  basemap: z.enum(['map', 'winter', 'hybrid']).nullable(),
  layers: z.record(z.string(), z.boolean()),
  hidden: hiddenSchema.nullable().optional(),
});

export type MapPreferences = {
  basemap: Basemap | null;
  layers: LayerChoices;
  /** What the user unchecked in the legend's edit mode; missing or null means nothing was saved: all is shown. */
  hidden?: HiddenSymbolsSaved | null;
};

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
    body: { basemap, layers, ...(preferences.hidden ? { hidden: preferences.hidden } : {}) },
    schema: preferencesSchema,
  });
}

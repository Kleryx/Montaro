import type { MapConfig } from '@montaro/map-style';
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `GET /api/v1/map/config` (contract in issue #35). */
export const mapConfigSchema = z.object({
  data_version: z.string(),
  tiles_base_url: z.string(),
  sources: z.record(z.string(), z.string().nullable()),
  sprite: z.string().nullable(),
  glyphs: z.string().nullable(),
  attribution: z.array(z.string()),
  max_bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});

export type MapConfigResponse = z.infer<typeof mapConfigSchema>;

export const MAP_CONFIG_KEY = ['map', 'config'] as const;

export function fetchMapConfig(signal?: AbortSignal): Promise<MapConfigResponse> {
  return apiFetch('/api/v1/map/config', { schema: mapConfigSchema, signal });
}

/** Adds `?v=<data_version>` to every source URL so a new data version bypasses tile caches. */
export function withDataVersion(config: MapConfigResponse): MapConfig {
  const version = encodeURIComponent(config.data_version);
  const sources: Record<string, string | null> = {};
  for (const [id, url] of Object.entries(config.sources)) {
    sources[id] = url === null ? null : `${url}${url.includes('?') ? '&' : '?'}v=${version}`;
  }
  return { ...config, sources };
}

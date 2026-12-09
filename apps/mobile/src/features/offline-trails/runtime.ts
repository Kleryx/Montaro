import type { MapLocale } from '@montaro/map-style';

import { mapLibreGateway } from '@/features/offline-regions/packs';
import { resolveMapStyle } from '@/features/map';

import type { OfflineDeps } from './service';
import { getDatabase } from './store';

/** The services with the real database and MapLibre. */
export function createOfflineDeps(locale: MapLocale): OfflineDeps {
  return {
    db: getDatabase(),
    gateway: mapLibreGateway,
    async resolveStyle() {
      const resolved = await resolveMapStyle({ theme: 'light', locale });
      return { styleUri: resolved.styleUri };
    },
    now: () => Date.now(),
  };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { ALL_LAYER_GROUPS } from '@montaro/map-style';
import type { ImageSourcePropType } from 'react-native';

/**
 * The layer choices of the map, as on the web (`apps/web/src/features/map-layers/groups.ts`):
 * a base map (drawn, winter or satellite with names) and a few switches, each one name for the
 * user and one or more style groups behind it. Trails and points of interest have no switch:
 * they are the point of the map (owner, 12.12.2026).
 */
export const BASEMAPS = ['map', 'winter', 'hybrid'] as const;
export type Basemap = (typeof BASEMAPS)[number];

export interface LayerToggle {
  id: string;
  groups: readonly string[];
  /** Shown before the user chooses; missing means shown. */
  defaultShown?: boolean;
}

/** In display order; only the ones whose groups the style has appear. */
export const LAYER_TOGGLES: readonly LayerToggle[] = [
  { id: 'relief', groups: ['hillshade'] },
  { id: 'contours', groups: ['contours'] },
  { id: 'protected_areas', groups: ['protected_areas'] },
  // Off until the user turns it on; the winter map turns it on (as on the web).
  { id: 'slope', groups: ['slope'], defaultShown: false },
  { id: 'signal', groups: ['signal'] },
  { id: 'alerts', groups: ['alerts'] },
  { id: 'hazards', groups: ['hazards'] },
];

/** The image already has its own light and shadow. */
const HIDDEN_ON_SATELLITE = new Set(['hillshade']);

/** The small captures of the web's map, the same pictures as `apps/web/public/map-previews`. */
export const PREVIEWS: Partial<Record<string, ImageSourcePropType>> = {
  map: require('../../../assets/map-previews/map.webp'),
  winter: require('../../../assets/map-previews/winter.webp'),
  hybrid: require('../../../assets/map-previews/hybrid.webp'),
  relief: require('../../../assets/map-previews/relief.webp'),
  contours: require('../../../assets/map-previews/contours.webp'),
  protected_areas: require('../../../assets/map-previews/protected_areas.webp'),
  slope: require('../../../assets/map-previews/slope.webp'),
};

export interface LayerChoices {
  basemap: Basemap;
  /** The user's choice per switch; a missing switch keeps its default. */
  shown: Record<string, boolean>;
}

export const DEFAULT_CHOICES: LayerChoices = { basemap: 'map', shown: {} };

export function isShown(choices: LayerChoices, id: string): boolean {
  const choice = choices.shown[id];
  if (choice !== undefined) return choice;
  if (choices.basemap === 'winter' && id === 'slope') return true;
  return LAYER_TOGGLES.find((toggle) => toggle.id === id)?.defaultShown ?? true;
}

/** The style groups to build: every group, less the switched-off ones and what the base map hides. */
export function enabledGroupsFor(choices: LayerChoices): string[] {
  const hybrid = choices.basemap === 'hybrid';
  const off = new Set<string>();
  for (const toggle of LAYER_TOGGLES) {
    if (!isShown(choices, toggle.id)) toggle.groups.forEach((group) => off.add(group));
  }
  return ALL_LAYER_GROUPS.filter((group) => {
    if (group === 'satellite') return hybrid;
    if (hybrid && HIDDEN_ON_SATELLITE.has(group)) return false;
    return !off.has(group);
  });
}

/** Switches whose layers need a source of their own; without it (not configured) they are left out. */
const NEEDS_SOURCE: Record<string, string> = {
  slope: 'slope',
  signal: 'signal',
  alerts: 'alerts',
  hazards: 'hazards',
};

/** The switches the map can show, by the sources of the configuration. */
export function availableToggles(sources: Record<string, string | null | undefined>): LayerToggle[] {
  return LAYER_TOGGLES.filter((toggle) => {
    const source = NEEDS_SOURCE[toggle.id];
    return source === undefined || Boolean(sources[source]);
  });
}

/** The groups that draw something: a group whose source is not configured has no layers. */
export function groupsWithData(
  groups: readonly string[],
  sources: Record<string, string | null | undefined>,
): string[] {
  return groups.filter((group) => !(group in NEEDS_SOURCE) || Boolean(sources[NEEDS_SOURCE[group] ?? group]));
}

const STORAGE_KEY = 'montaro.map.layerChoices.v2';

export async function loadLayerChoices(): Promise<LayerChoices> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const data = raw ? (JSON.parse(raw) as Partial<LayerChoices>) : {};
    const basemap = BASEMAPS.includes(data.basemap as Basemap) ? (data.basemap as Basemap) : 'map';
    const shown: Record<string, boolean> = {};
    if (data.shown && typeof data.shown === 'object') {
      for (const [id, value] of Object.entries(data.shown)) {
        if (typeof value === 'boolean') shown[id] = value;
      }
    }
    return { basemap, shown };
  } catch {
    return DEFAULT_CHOICES;
  }
}

export async function saveLayerChoices(choices: LayerChoices): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
}

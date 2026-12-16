import AsyncStorage from '@react-native-async-storage/async-storage';
import { ALL_LAYER_GROUPS, buildStyle, groupOf, type MapLocale, type MapTheme } from '@montaro/map-style';
import { File, Paths } from 'expo-file-system';

import type { Basemap } from './layerChoices';
import { fetchMapConfig, mapConfigSchema, withDataVersion, type MapConfigResponse } from './config';

export const MAP_CONFIG_STORAGE_KEY = 'montaro:map-config';
export const MAP_GROUPS_STORAGE_KEY = 'montaro:map-disabled-groups';

/** How long the app waits for the API before it falls back to the saved configuration. */
export const CONFIG_TIMEOUT_MS = 8000;

export type MapStyleSource = 'network' | 'cache';

/** The terrain exaggeration and camera tilt of 3D mode, the same as on the web. */
export const TERRAIN_EXAGGERATION = 1.3;
export const TERRAIN_PITCH = 60;

export interface ResolvedMapStyle {
  /** `file://` URI of the style JSON, used as the map style. */
  styleUri: string;
  config: MapConfigResponse;
  source: MapStyleSource;
}

export class MapUnavailableError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'MapUnavailableError';
    this.code = code;
  }
}

/** The configuration saved by the last successful download, or `null` if none or unreadable. */
export async function loadCachedConfig(): Promise<MapConfigResponse | null> {
  try {
    const raw = await AsyncStorage.getItem(MAP_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = mapConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveConfig(config: MapConfigResponse): Promise<void> {
  await AsyncStorage.setItem(MAP_CONFIG_STORAGE_KEY, JSON.stringify(config));
}

/**
 * `map-style-<theme>-<locale>.json` with every layer group. A style with some groups switched off
 * gets a suffix, so the full file stays the one that offline packs use.
 */
export function styleFileName(
  theme: MapTheme,
  locale: MapLocale,
  enabledGroups?: readonly string[],
  terrain3d = false,
  basemap: Basemap = 'map',
): string {
  const base = `map-style-${theme}-${locale}${terrain3d ? '-3d' : ''}${basemap === 'map' ? '' : `-${basemap}`}`;
  if (!enabledGroups) return `${base}.json`;
  const enabled = new Set(enabledGroups);
  if (ALL_LAYER_GROUPS.every((group) => enabled.has(group))) return `${base}.json`;
  const suffix = [...enabled]
    .sort()
    .join('_')
    .replace(/[^a-z0-9_]/gi, '');
  return `${base}-${suffix}.json`;
}

/** Writes the JSON in the app's document directory and returns its `file://` URI. */
export function writeStyleFile(name: string, json: string): string {
  const file = new File(Paths.document, name);
  if (!file.exists) file.create();
  file.write(json);
  return file.uri;
}

async function fetchWithTimeout(): Promise<MapConfigResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG_TIMEOUT_MS);
  try {
    return await fetchMapConfig(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolveOptions {
  theme: MapTheme;
  locale: MapLocale;
  enabledGroups?: readonly string[];
  /** 3D terrain (#1315), as on the web: the elevation source raised 1.3 times. */
  terrain3d?: boolean;
  /** The base map chosen in the layers panel; `hybrid` is the satellite image with the names. */
  basemap?: Basemap;
  /** Replaces the network call (used by other features and by tests later). */
  fetchConfig?: () => Promise<MapConfigResponse>;
}

/**
 * Downloads the configuration (and saves it), or reuses the saved one without internet, then
 * builds the style with `buildStyle` and writes it as a local file for `styleURL`.
 */
export async function resolveMapStyle(options: ResolveOptions): Promise<ResolvedMapStyle> {
  const {
    theme,
    locale,
    enabledGroups,
    terrain3d = false,
    basemap = 'map',
    fetchConfig = fetchWithTimeout,
  } = options;
  let config: MapConfigResponse;
  let source: MapStyleSource = 'network';
  try {
    config = await fetchConfig();
    await saveConfig(config).catch(() => undefined);
  } catch (error) {
    const cached = await loadCachedConfig();
    if (!cached) {
      const code =
        error instanceof Error && 'code' in error && typeof error.code === 'string'
          ? error.code
          : 'network_error';
      throw new MapUnavailableError(code, 'Map configuration is not available.');
    }
    config = cached;
    source = 'cache';
  }

  const style = buildStyle({
    theme,
    locale,
    config: withDataVersion(config),
    ...(enabledGroups ? { enabledGroups } : {}),
    // The relief outside Romania is an inline `data:` image, which MapLibre Native cannot read
    // ("Unable to parse resourceUrl data:…"); the mobile style leaves it out (#1315).
    outsideRelief: false,
  });
  applyBasemap(style, basemap);
  // Same terrain as the web's 3D button: the `terrain` elevation source, exaggerated 1.3 times.
  if (terrain3d && style.sources.terrain) {
    style.terrain = { source: 'terrain', exaggeration: TERRAIN_EXAGGERATION };
  }
  try {
    const styleUri = writeStyleFile(
      styleFileName(theme, locale, enabledGroups, terrain3d, basemap),
      JSON.stringify(style),
    );
    return { styleUri, config, source };
  } catch {
    throw new MapUnavailableError('style_write_failed', 'The map style could not be saved.');
  }
}

/** Layers the style hides until a panel turns them on (`layout.visibility: none`). */
const SHOWN_WHEN_BUILT = new Set(['satellite', 'slope']);
/** Only on the drawn map. */
const MAP_ONLY_LAYERS = new Set(['buildings']);
/** Labels that get light text on a dark halo over the image (as on the web). */
const HYBRID_LABELS = new Set(['places', 'pois', 'peaks', 'trails-labels']);
const HYBRID_TEXT = { 'text-color': '#FFFFFF', 'text-halo-color': '#1B1F1C', 'text-halo-width': 1.8 };

/**
 * What the web does at run time with `setLayoutProperty`, done once in the file: the satellite and
 * slope layers are shown when their group is in the style, and over the image the buildings go
 * and the names get light text.
 */
function applyBasemap(style: ReturnType<typeof buildStyle>, basemap: Basemap): void {
  const hybrid = basemap === 'hybrid';
  style.layers = style.layers.filter((layer) => !(hybrid && MAP_ONLY_LAYERS.has(layer.id)));
  for (const layer of style.layers) {
    const group = groupOf(layer);
    if (group && SHOWN_WHEN_BUILT.has(group)) {
      layer.layout = { ...(layer.layout ?? {}), visibility: 'visible' } as never;
    }
    if (hybrid && layer.type === 'symbol' && HYBRID_LABELS.has(layer.id)) {
      layer.paint = { ...(layer.paint ?? {}), ...HYBRID_TEXT } as never;
    }
  }
}

export async function loadDisabledGroups(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(MAP_GROUPS_STORAGE_KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveDisabledGroups(groups: readonly string[]): Promise<void> {
  await AsyncStorage.setItem(MAP_GROUPS_STORAGE_KEY, JSON.stringify(groups));
}

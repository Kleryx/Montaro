/**
 * Categoriile de POI adăugate în #1078, fiecare grup cu comutatorul lui din panoul de straturi.
 * Stratul `pois` nu le desenează; fiecare grup are stratul lui `pois-<grup>`.
 */
export const POI_EXTRA_GROUPS = {
  poi_wayside_cross: ['wayside_cross'],
  poi_ruins: ['ruins'],
  poi_mast: ['mast'],
  poi_weather_station: ['weather_station'],
  poi_barrier: ['barrier'],
  poi_via_ferrata: ['via_ferrata'],
  poi_landforms: ['couloir', 'sinkhole', 'gorge'],
} as const satisfies Record<string, readonly string[]>;

/** Grupurile de straturi (`metadata["montaro:group"]`), în ordinea în care apar în stil. */
export const MAP_LAYER_GROUPS = [
  'basemap',
  'hillshade',
  'contours',
  'protected_areas',
  'trails',
  'trail_labels',
  'trailheads',
  'pois',
  ...(Object.keys(POI_EXTRA_GROUPS) as (keyof typeof POI_EXTRA_GROUPS)[]),
] as const;

/** Grupurile modulelor stub, completate de alte issues. */
export const EXTRA_LAYER_GROUPS = [
  'satellite',
  'slope',
  'mtb',
  'winter',
  'vertical',
  'signal',
  'alerts',
  'hazards',
] as const;

export const ALL_LAYER_GROUPS: readonly string[] = [...MAP_LAYER_GROUPS, ...EXTRA_LAYER_GROUPS];
export const GROUP_METADATA_KEY = 'montaro:group';

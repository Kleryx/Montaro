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

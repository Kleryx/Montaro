/** A switch in the layers panel: one name for the user, one or more style groups behind it. */
export interface LayerToggle {
  id: string;
  /** Values of `metadata["montaro:group"]` that the switch shows or hides. */
  groups: readonly string[];
  /** Shown before the user chooses; missing means shown. */
  defaultShown?: boolean;
}

/** In display order. A switch appears only when the current style has layers of one of its groups. */
export const LAYER_TOGGLES: readonly LayerToggle[] = [
  { id: 'trails', groups: ['trails', 'trail_labels', 'trailheads'] },
  { id: 'pois', groups: ['pois'] },
  { id: 'relief', groups: ['hillshade'] },
  { id: 'contours', groups: ['contours'] },
  { id: 'protected_areas', groups: ['protected_areas'] },
  { id: 'alerts', groups: ['alerts'] },
  { id: 'hazards', groups: ['hazards'] },
  { id: 'slope', groups: ['slope'] },
  { id: 'signal', groups: ['signal'] },
  { id: 'transport', groups: ['transport'] },
];

/**
 * The base map: the drawn map, the winter map (#712: cold colours, winter routes, slope and the
 * avalanche bulletin), the satellite image alone, or the satellite image with the names of places,
 * roads, huts and the trails over it (#711). The satellite (#643) is not a switch.
 */
export const BASEMAPS = ['map', 'winter', 'satellite', 'hybrid'] as const;
/** The base maps that need the satellite source. */
export const SATELLITE_BASEMAPS: readonly Basemap[] = ['satellite', 'hybrid'];
export type Basemap = (typeof BASEMAPS)[number];

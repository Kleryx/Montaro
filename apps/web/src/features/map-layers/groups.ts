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
  // Categories added in #1078, one switch each (landforms: couloirs, sinkholes and gorges);
  // antennas and barriers are off until the user turns them on.
  { id: 'poi_wayside_cross', groups: ['poi_wayside_cross'] },
  { id: 'poi_ruins', groups: ['poi_ruins'] },
  { id: 'poi_via_ferrata', groups: ['poi_via_ferrata'] },
  { id: 'poi_weather_station', groups: ['poi_weather_station'] },
  { id: 'poi_landforms', groups: ['poi_landforms'] },
  { id: 'poi_mast', groups: ['poi_mast'], defaultShown: false },
  { id: 'poi_barrier', groups: ['poi_barrier'], defaultShown: false },
  { id: 'relief', groups: ['hillshade'] },
  { id: 'contours', groups: ['contours'] },
  { id: 'protected_areas', groups: ['protected_areas'] },
  { id: 'alerts', groups: ['alerts'] },
  { id: 'hazards', groups: ['hazards'] },
  // Off until the user turns it on (owner, 12.12.2026); the winter map still turns it on.
  { id: 'slope', groups: ['slope'], defaultShown: false },
  { id: 'signal', groups: ['signal'] },
  { id: 'transport', groups: ['transport'] },
  // Photos by position (#749): on by default (owner, 12.12.2026).
  { id: 'photos', groups: ['photos'] },
];

/**
 * The base map: the drawn map, the winter map (#712: cold colours, winter routes, slope and the
 * avalanche bulletin), the satellite image alone, or the satellite image with the names of places,
 * roads, huts and the trails over it (#711). The satellite (#643) is not a switch.
 */
export const BASEMAPS = ['map', 'winter', 'satellite', 'hybrid'] as const;
/** The base maps that need the satellite source. */
export const SATELLITE_BASEMAPS: readonly Basemap[] = ['satellite', 'hybrid'];
/** The base maps offered in the panel: the image always comes with the names (owner, 12.12.2026). */
export const BASEMAP_CHOICES: readonly Basemap[] = ['map', 'winter', 'hybrid'];
/** Always on, without a switch: trails and places are the point of the map (owner, 12.12.2026). */
export const ALWAYS_SHOWN: ReadonlySet<string> = new Set(['trails', 'pois']);
export type Basemap = (typeof BASEMAPS)[number];

/**
 * The categories of the points of interest layer (`category` in `pois.pmtiles`), grouped into the
 * switches shown under „Puncte de interes” (#716). Every category of `poiIcons.ts` is in exactly
 * one group; `other` takes what the others do not name.
 */
export interface PoiCategoryGroup {
  id: string;
  /** Values of `category` the switch shows or hides. */
  categories: readonly string[];
}

export const POI_CATEGORY_GROUPS: readonly PoiCategoryGroup[] = [
  { id: 'water', categories: ['spring', 'drinking_water'] },
  { id: 'huts', categories: ['alpine_hut'] },
  { id: 'refuges', categories: ['wilderness_hut', 'shelter'] },
  { id: 'peaks', categories: ['peak', 'saddle'] },
  { id: 'viewpoints', categories: ['viewpoint'] },
  { id: 'access', categories: ['parking', 'bus_stop'] },
  // Same ids as the switches of the same name in `LAYER_TOGGLES`: these categories are listed
  // in the legend only while their switch is on.
  { id: 'poi_wayside_cross', categories: ['wayside_cross'] },
  { id: 'poi_ruins', categories: ['ruins'] },
  { id: 'poi_via_ferrata', categories: ['via_ferrata'] },
  { id: 'poi_weather_station', categories: ['weather_station'] },
  { id: 'poi_landforms', categories: ['couloir', 'sinkhole', 'gorge'] },
  { id: 'poi_mast', categories: ['mast'] },
  { id: 'poi_barrier', categories: ['barrier'] },
  {
    id: 'other',
    categories: [
      'camp_site',
      'waterfall',
      'cave_entrance',
      'lake',
      'mountain_rescue',
      'picnic_site',
      'information',
      'guidepost',
      'place',
      'climbing_crag',
    ],
  },
];

/** Where the choice for a category group is kept, next to the layer switches. */
export function poiChoiceId(id: string): string {
  return `poi:${id}`;
}

/** Water points: OSM does not tell Muntaro whether the water can be drunk. */
export const WATER_CATEGORIES: readonly string[] = ['spring', 'drinking_water'];

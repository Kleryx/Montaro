/** Categories of a place, as the API sends them. */
export const PLACE_CATEGORIES = [
  'peak',
  'saddle',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'camp_site',
  'spring',
  'drinking_water',
  'viewpoint',
  'waterfall',
  'cave_entrance',
  'lake',
  'parking',
  'bus_stop',
  'mountain_rescue',
  'picnic_site',
  'information',
  'guidepost',
  'place',
  'climbing_crag',
  'wayside_cross',
  'ruins',
  'mast',
  'weather_station',
  'barrier',
  'via_ferrata',
  'couloir',
  'sinkhole',
  'gorge',
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export function isPlaceCategory(value: string): value is PlaceCategory {
  return (PLACE_CATEGORIES as readonly string[]).includes(value);
}

/** Only mountain huts get the fixed "confirm with the hut" notice. */
export function isHut(category: string): boolean {
  return category === 'alpine_hut';
}

const ICON_PATHS = {
  peak: 'M3 19l6-11 4 6 3-4 5 9z',
  saddle: 'M3 17c3-8 6-8 9-2 3-6 6-6 9 2',
  hut: 'M4 11l8-6 8 6v8H4zM10 19v-5h4v5',
  water: 'M12 4c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z',
  camp: 'M3 19L12 5l9 14zM12 19v-6',
  pin: 'M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21zM12 7.5v4',
  transport: 'M5 5h14v10H5zM8 19l1.5-4M16 19l-1.5-4M5 10h14',
} as const;

type IconKey = keyof typeof ICON_PATHS;

const ICON_OF: Record<string, IconKey> = {
  peak: 'peak',
  saddle: 'saddle',
  alpine_hut: 'hut',
  wilderness_hut: 'hut',
  shelter: 'hut',
  spring: 'water',
  drinking_water: 'water',
  waterfall: 'water',
  lake: 'water',
  camp_site: 'camp',
  picnic_site: 'camp',
  bus_stop: 'transport',
  parking: 'transport',
};

export function iconPath(category: string): string {
  return ICON_PATHS[ICON_OF[category] ?? 'pin'];
}

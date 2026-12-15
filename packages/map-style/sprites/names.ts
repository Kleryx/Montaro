/** Numele iconurilor din sprite-ul `montaro` (contractul din #73): un SVG pentru fiecare. */

export const MARKING_SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
export const MARKING_COLORS = ['red', 'blue', 'yellow', 'other'] as const;

export const POI_CATEGORIES = [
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
  // Adăugate în #1078 (SVG-urile există; lista trebuie să le cuprindă ca să fie în contractul sprite-ului).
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

/** Rapoartele comunitare de pericol (#1295): disc colorat pe tip, pictogramă albă. */
export const HAZARD_TYPES = [
  'bear',
  'sheepdog',
  'infrastructure',
  'rockfall',
  'fallen_tree',
  'flooding',
  'other',
] as const;

export const MARKING_NAMES: readonly string[] = MARKING_SHAPES.flatMap((shape) =>
  MARKING_COLORS.map((color) => `marking-${shape}-${color}`),
);

export const POI_NAMES: readonly string[] = POI_CATEGORIES.map((category) => `poi-${category}`);

export const SPRITE_NAMES: readonly string[] = [
  ...MARKING_NAMES,
  'marking-unknown',
  ...POI_NAMES,
  ...HAZARD_TYPES.map((type) => `hazard-${type}`),
  'cluster',
  'peak-mark',
  'mtb-bicycle',
  'winter-ski',
  'winter-snowshoe',
];

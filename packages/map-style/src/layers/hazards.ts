import type { ExpressionSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Rapoartele comunitare de pericol (`GET /api/v1/tiles/hazards`, stratul `hazards`).
 * Nu sunt alerte oficiale: au alt stil (iconiță rotundă colorată pe tip, cu contur maro închis,
 * #1295, și etichetă cu tipul), iar legenda spune că sunt neverificate.
 */
export const group = 'hazards';

export const HAZARD_TYPES = [
  'bear',
  'sheepdog',
  'infrastructure',
  'rockfall',
  'fallen_tree',
  'flooding',
  'other',
] as const;
export type HazardType = (typeof HAZARD_TYPES)[number];

/** Culoarea de umplere a fiecărui tip; tipul se vede și din icon și din etichetă, nu doar din culoare. */
export const HAZARD_COLORS: Record<HazardType, string> = {
  bear: '#8A4B08',
  sheepdog: '#B45309',
  infrastructure: '#6D28D9',
  rockfall: '#475569',
  fallen_tree: '#3F6212',
  flooding: '#1D4ED8',
  other: '#0F766E',
};

/** Contur și halou comune: fac rapoartele recognoscibile și distincte de alertele oficiale. */
export const HAZARD_STROKE = '#FFFFFF';
export const HAZARD_RING = '#3B1F04';

const SOURCE = { source: 'hazards', 'source-layer': 'hazards' } as const;
const FONT = ['Noto Sans Bold'];

/** Etichetele sunt în tile-uri doar ca tip, deci textul bilingv stă aici („Urs · Bear”). */
export const HAZARD_LABELS: Record<HazardType, string> = {
  bear: 'Urs · Bear',
  sheepdog: 'Câini de stână · Sheepdogs',
  infrastructure: 'Infrastructură · Infrastructure',
  rockfall: 'Căderi de pietre · Rockfall',
  fallen_tree: 'Copac căzut · Fallen tree',
  flooding: 'Zonă inundată · Flooded area',
  other: 'Alt pericol · Other hazard',
};

const byType = (values: Record<HazardType, string>): ExpressionSpecification =>
  [
    'match',
    ['get', 'type'],
    ...HAZARD_TYPES.flatMap((type) => [type, values[type]]),
    values.other,
  ] as unknown as ExpressionSpecification;

export const layers: LayerSpecification[] = [
  {
    id: 'hazards-icons',
    type: 'symbol',
    ...SOURCE,
    minzoom: 8,
    layout: {
      // The icon is the whole symbol (#1295): a disc in the type's colour with its own white
      // pictogram and the dark brown edge of community reports.
      'icon-image': ['concat', 'hazard-', ['get', 'type']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.7, 14, 1.1],
      'icon-allow-overlap': true,
    },
    metadata: { [GROUP_METADATA_KEY]: group },
  },
  {
    id: 'hazards-labels',
    type: 'symbol',
    ...SOURCE,
    minzoom: 13,
    layout: {
      'text-field': byType(HAZARD_LABELS),
      'text-font': FONT,
      'text-size': 12,
      'text-anchor': 'top',
      'text-offset': [0, 1.4],
      'text-optional': true,
    },
    paint: {
      'text-color': HAZARD_RING,
    },
    metadata: { [GROUP_METADATA_KEY]: group },
  },
];

export const legend: LegendEntry[] = [
  ...HAZARD_TYPES.map((type) => ({
    color: HAZARD_COLORS[type],
    icon: `hazard-${type}`,
    labelKey: `hazards.types.${type}`,
  })),
  { labelKey: 'hazards.unverified' },
];

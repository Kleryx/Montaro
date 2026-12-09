import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
} from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Traseele de iarnă (`activity` = `ski_touring` sau `snowshoe` în stratul `trail_lines`), desenate
 * distinct după modelul liniei, nu doar după culoare: rachetele de zăpadă cu linie punctată,
 * schiul de tură cu linie întreruptă, fiecare cu iconul lui de-a lungul liniei de la zoom 13.
 * Dificultatea (`piste_difficulty`, din `piste:difficulty`) apare de la zoom 14, doar unde există;
 * nu se deduce din alte etichete. Nu se calculează și nu se afișează risc de avalanșă.
 */
export const group = 'winter';

export const WINTER_COLORS = { line: '#0B5C8C', casing: '#FFFFFF', text: '#073B5A' } as const;

const SOURCE = { source: 'trails', 'source-layer': 'trail_lines' } as const;
const FONT = ['Noto Sans Bold'];

const IS_SNOWSHOE: FilterSpecification = ['==', ['get', 'activity'], 'snowshoe'];
const IS_SKI_TOURING: FilterSpecification = ['==', ['get', 'activity'], 'ski_touring'];
const HAS_DIFFICULTY: FilterSpecification = [
  'all',
  ['in', ['get', 'activity'], ['literal', ['snowshoe', 'ski_touring']]],
  ['has', 'piste_difficulty'],
];

const metadata = { [GROUP_METADATA_KEY]: group };
const WIDTH: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 8, 2, 16, 5];

export const layers: LayerSpecification[] = [
  {
    id: 'winter-snowshoe-line',
    type: 'line',
    ...SOURCE,
    filter: IS_SNOWSHOE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': WINTER_COLORS.line,
      'line-width': WIDTH,
      'line-dasharray': [0.1, 2],
    },
    metadata,
  },
  {
    id: 'winter-ski-touring-line',
    type: 'line',
    ...SOURCE,
    filter: IS_SKI_TOURING,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': WINTER_COLORS.line,
      'line-width': WIDTH,
      'line-dasharray': [6, 3],
    },
    metadata,
  },
  {
    id: 'winter-snowshoe-icons',
    type: 'symbol',
    ...SOURCE,
    filter: IS_SNOWSHOE,
    minzoom: 13,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 300,
      'icon-image': 'winter-snowshoe',
      'icon-allow-overlap': true,
      'icon-rotation-alignment': 'viewport',
    },
    metadata,
  },
  {
    id: 'winter-ski-touring-icons',
    type: 'symbol',
    ...SOURCE,
    filter: IS_SKI_TOURING,
    minzoom: 13,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 300,
      'icon-image': 'winter-ski',
      'icon-allow-overlap': true,
      'icon-rotation-alignment': 'viewport',
    },
    metadata,
  },
  {
    id: 'winter-difficulty-labels',
    type: 'symbol',
    ...SOURCE,
    filter: HAS_DIFFICULTY,
    minzoom: 14,
    layout: {
      'symbol-placement': 'line',
      'text-field': ['to-string', ['get', 'piste_difficulty']],
      'text-font': FONT,
      'text-size': 12,
    },
    paint: {
      'text-color': WINTER_COLORS.text,
      'text-halo-color': WINTER_COLORS.casing,
      'text-halo-width': 1.5,
    },
    metadata,
  },
];

export const legend: LegendEntry[] = [
  { color: WINTER_COLORS.line, icon: 'winter-snowshoe', labelKey: 'map-winter.snowshoe' },
  { color: WINTER_COLORS.line, icon: 'winter-ski', labelKey: 'map-winter.skiTouring' },
  { labelKey: 'map-winter.difficulty' },
  { labelKey: 'map-winter.note' },
];

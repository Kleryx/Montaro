import type { FilterSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Traseele MTB și de ciclism (`activity` = `mtb` sau `bicycle` în stratul `trail_lines`):
 * linie întreruptă dublă (două linii cu contrast, deci se deosebesc de potecile de drumeție și
 * fără culoare), icon de bicicletă de-a lungul liniei de la zoom 13 și gradul `S{n}` (`mtb:scale`)
 * de la zoom 14, doar unde proprietatea `mtb_scale_max` există. Dificultatea nu se deduce din alte etichete.
 */
export const group = 'mtb';

export const MTB_ACTIVITIES = ['mtb', 'bicycle'] as const;
export const MTB_COLORS = { outer: '#5B2C83', inner: '#FFFFFF', text: '#3B1A5A' } as const;

const SOURCE = { source: 'trails', 'source-layer': 'trail_lines' } as const;
const FONT = ['Noto Sans Bold'];

const IS_MTB: FilterSpecification = ['in', ['get', 'activity'], ['literal', [...MTB_ACTIVITIES]]];
const HAS_SCALE: FilterSpecification = ['all', IS_MTB, ['has', 'mtb_scale_max']];

const metadata = { [GROUP_METADATA_KEY]: group };

export const layers: LayerSpecification[] = [
  {
    id: 'mtb-line-outer',
    type: 'line',
    ...SOURCE,
    filter: IS_MTB,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': MTB_COLORS.outer,
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3, 16, 7],
      'line-dasharray': [3, 2],
    },
    metadata,
  },
  {
    id: 'mtb-line-inner',
    type: 'line',
    ...SOURCE,
    filter: IS_MTB,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': MTB_COLORS.inner,
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 16, 2.5],
      'line-dasharray': [3, 2],
    },
    metadata,
  },
  {
    id: 'mtb-icons',
    type: 'symbol',
    ...SOURCE,
    filter: IS_MTB,
    minzoom: 13,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 300,
      'icon-image': 'mtb-bicycle',
      'icon-allow-overlap': true,
      'icon-rotation-alignment': 'viewport',
    },
    metadata,
  },
  {
    id: 'mtb-scale-labels',
    type: 'symbol',
    ...SOURCE,
    filter: HAS_SCALE,
    minzoom: 14,
    layout: {
      'symbol-placement': 'line',
      'text-field': ['concat', 'S', ['to-string', ['get', 'mtb_scale_max']]],
      'text-font': FONT,
      'text-size': 12,
    },
    paint: {
      'text-color': MTB_COLORS.text,
      'text-halo-color': '#FFFFFF',
      'text-halo-width': 1.5,
    },
    metadata,
  },
];

export const legend: LegendEntry[] = [
  { color: MTB_COLORS.outer, icon: 'mtb-bicycle', labelKey: 'map-mtb.route' },
  { labelKey: 'map-mtb.scale' },
  { labelKey: 'map-mtb.unknownScale' },
];

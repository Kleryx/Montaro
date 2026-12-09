import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Via ferrata și zonele de cățărare din OSM. Montaro arată doar unde sunt și gradele din OSM,
 * fără instrucțiuni tehnice. Via ferrata sunt trasee cu `activity = via_ferrata` în stratul
 * `trail_lines`; zonele de cățărare sunt POI cu `category = climbing_crag`.
 */
export const group = 'vertical';

export const VIA_FERRATA_COLOR = '#9F1239';
const FONT = ['Noto Sans Bold'];

const IS_VIA_FERRATA = ['==', ['get', 'activity'], 'via_ferrata'] as const;
const IS_CRAG = ['==', ['get', 'category'], 'climbing_crag'] as const;
const metadata = { [GROUP_METADATA_KEY]: group };

export const layers: LayerSpecification[] = [
  {
    // Linie cu hașuri, mai lată decât traseul: se vede pe margini, chiar sub linia traseului.
    id: 'vertical-via-ferrata-hatch',
    type: 'line',
    source: 'trails',
    'source-layer': 'trail_lines',
    minzoom: 9,
    filter: IS_VIA_FERRATA as unknown as LayerSpecification['filter'],
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: {
      'line-color': VIA_FERRATA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 4, 16, 9],
      'line-dasharray': [0.6, 1.2],
    },
    metadata,
  } as LayerSpecification,
  {
    id: 'vertical-via-ferrata-labels',
    type: 'symbol',
    source: 'trails',
    'source-layer': 'trail_lines',
    minzoom: 12,
    filter: IS_VIA_FERRATA as unknown as LayerSpecification['filter'],
    layout: {
      'symbol-placement': 'line',
      'text-field': ['coalesce', ['get', 'name'], 'Via ferrata'],
      'text-font': FONT,
      'text-size': 12,
      'text-optional': true,
    },
    paint: {
      'text-color': VIA_FERRATA_COLOR,
      'text-halo-color': '#FFFFFF',
      'text-halo-width': 1.5,
    },
    metadata,
  } as LayerSpecification,
  {
    // Zonele de cățărare apar de la zoom 9 (stratul general de POI începe la 11).
    id: 'vertical-crags',
    type: 'symbol',
    source: 'pois',
    'source-layer': 'pois',
    minzoom: 9,
    filter: IS_CRAG as unknown as LayerSpecification['filter'],
    layout: {
      'icon-image': 'poi-climbing_crag',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 14, 1],
      'icon-allow-overlap': true,
    },
    metadata,
  } as LayerSpecification,
];

export const legend: LegendEntry[] = [
  { color: VIA_FERRATA_COLOR, labelKey: 'map-vertical.viaFerrata' },
  { icon: 'poi-climbing_crag', labelKey: 'map-vertical.crag' },
  { labelKey: 'map-vertical.disclaimer' },
];

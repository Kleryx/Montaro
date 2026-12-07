import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/** Unghiul pantei calculat din DEM (`tiles slope`). Nu arată riscul de avalanșă. */
export const group = 'slope';

/** Culorile claselor, aceleași cu cele scrise de pipeline (`pipelines/.../tiles/slope.py`). */
export const SLOPE_CLASS_COLORS = {
  '25-30': '#F2E94E',
  '30-35': '#F5A623',
  '35-40': '#E8452C',
  '40-45': '#B31B9E',
  over45: '#5E2CA5',
} as const;

export const layers: LayerSpecification[] = [
  {
    id: 'slope',
    type: 'raster',
    source: 'slope',
    minzoom: 11,
    layout: { visibility: 'none' },
    paint: { 'raster-opacity': 0.55 },
    metadata: { [GROUP_METADATA_KEY]: group },
  },
];

export const legend: LegendEntry[] = [
  { color: SLOPE_CLASS_COLORS['25-30'], labelKey: 'map-slope.classes.from25to30' },
  { color: SLOPE_CLASS_COLORS['30-35'], labelKey: 'map-slope.classes.from30to35' },
  { color: SLOPE_CLASS_COLORS['35-40'], labelKey: 'map-slope.classes.from35to40' },
  { color: SLOPE_CLASS_COLORS['40-45'], labelKey: 'map-slope.classes.from40to45' },
  { color: SLOPE_CLASS_COLORS.over45, labelKey: 'map-slope.classes.over45' },
  { labelKey: 'map-slope.disclaimer' },
];

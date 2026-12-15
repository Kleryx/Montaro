import type { LayerSpecification, SourceSpecification } from '@maplibre/maplibre-gl-style-spec';

import type { MapPalette } from '../themes';

import { ROMANIA_RING } from './mask-rings';
import { OUTSIDE_RELIEF_BOUNDS, OUTSIDE_RELIEF_WEBP } from './outside-relief';

export const MASK_SOURCE = 'country-mask';
export const MASK_FADE_SOURCE = 'outside-relief';

const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

/** Lumea fără România: din ea se desenează granița. */
export const maskSource: SourceSpecification = {
  type: 'geojson',
  data: {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [WORLD, ROMANIA_RING] } }],
  },
};

const { west, east, south, north } = OUTSIDE_RELIEF_BOUNDS;

/**
 * În afara țării doar relieful, ca imagine 2D (Natural Earth): fără orașe, drumuri sau trasee.
 * Imaginea e transparentă în România, deci harta noastră rămâne neatinsă.
 */
export const maskFadeSource: SourceSpecification = {
  type: 'image',
  url: OUTSIDE_RELIEF_WEBP,
  coordinates: [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ],
};

/** Relieful din afara țării și granița. */
export function maskLayers(palette: MapPalette): LayerSpecification[] {
  return [
    {
      id: 'outside-relief',
      type: 'raster',
      source: MASK_FADE_SOURCE,
      // Imaginea are ~1,5 km pe pixel: de aproape devine neclară, așa că se estompează după zoom 8.
      paint: {
        'raster-fade-duration': 0,
        'raster-resampling': 'linear',
        'raster-opacity': ['interpolate', ['linear'], ['zoom'], 8, 1, 10.5, 0.25],
        ...(palette.outsideRelief
          ? {
              'raster-brightness-max': palette.outsideRelief.brightnessMax,
              'raster-saturation': palette.outsideRelief.saturation,
              'raster-contrast': palette.outsideRelief.contrast,
            }
          : {}),
      },
    },
    {
      id: 'country-border',
      type: 'line',
      source: MASK_SOURCE,
      paint: {
        'line-color': palette.text,
        'line-opacity': 0.35,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 10, 2],
      },
    },
  ];
}

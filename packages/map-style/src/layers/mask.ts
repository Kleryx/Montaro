import type { LayerSpecification, SourceSpecification } from '@maplibre/maplibre-gl-style-spec';

import type { MapPalette } from '../themes';

import { FADE_BOUNDS, FADE_PNG, ROMANIA_RING } from './mask-rings';

export const MASK_SOURCE = 'country-mask';
export const MASK_FADE_SOURCE = 'country-mask-fade';

/** Culoarea din afara țării, aceeași pe toate hărțile (și în imaginea `FADE_PNG`). */
const OUTSIDE = '#0e1210';

const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

const { west, east, south, north } = FADE_BOUNDS;

/** k=0: lumea fără România, pentru graniță. k=1: lumea fără dreptunghiul imaginii, opacă. */
export const maskSource: SourceSpecification = {
  type: 'geojson',
  data: {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { k: 0 }, geometry: { type: 'Polygon', coordinates: [WORLD, ROMANIA_RING] } },
      {
        type: 'Feature',
        properties: { k: 1 },
        geometry: {
          type: 'Polygon',
          coordinates: [
            WORLD,
            [
              [west, south],
              [west, north],
              [east, north],
              [east, south],
              [west, south],
            ],
          ],
        },
      },
    ],
  },
};

/**
 * Trecerea lină de la țară la exterior: o imagine transparentă în România care se întunecă pe
 * 33 km de la graniță. Fiind o imagine, harta o netezește la orice zoom, fără trepte.
 */
export const maskFadeSource: SourceSpecification = {
  type: 'image',
  url: FADE_PNG,
  coordinates: [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ],
};

/** Întunecă tot ce e în afara țării, lin de la graniță, și desenează granița. */
export function maskLayers(palette: MapPalette): LayerSpecification[] {
  return [
    {
      id: 'country-mask-fade',
      type: 'raster',
      source: MASK_FADE_SOURCE,
      paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
    },
    {
      id: 'country-mask',
      type: 'fill',
      source: MASK_SOURCE,
      filter: ['==', ['get', 'k'], 1],
      paint: { 'fill-color': OUTSIDE, 'fill-opacity': 1, 'fill-antialias': false },
    },
    {
      id: 'country-border',
      type: 'line',
      source: MASK_SOURCE,
      filter: ['==', ['get', 'k'], 0],
      paint: {
        'line-color': palette.text,
        'line-opacity': 0.35,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 10, 2],
      },
    },
  ];
}

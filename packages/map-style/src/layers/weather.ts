import type { RasterLayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';

/**
 * Vremea pe hartă (#647): un singur strat raster din prognoza ECMWF (#646), ales de utilizator peste
 * harta de bază. Nu face parte din `buildStyle`, fiindcă fișierul PMTiles se schimbă cu fiecare
 * rulare și oră: clienții îl adaugă după `map/config.weather`.
 */
export const WEATHER_GROUP = 'weather';
export const WEATHER_LAYER_ID = 'weather';
export const WEATHER_SOURCE_ID = 'weather';

/** Straturile pe care le publică `tiles weather`, în ordinea din selector. */
export const WEATHER_LAYERS = ['temp', 'wind', 'precip', 'clouds'] as const;
export type WeatherLayerName = (typeof WEATHER_LAYERS)[number];

/** Transparența stratului de vreme, ca harta de dedesubt să rămână lizibilă. */
export const WEATHER_OPACITY = 0.7;

/**
 * Cheia din `metadata` a unui strat cu textul de atribuire cerut de sursa lui; harta îl arată cât timp
 * stratul e vizibil.
 */
export const ATTRIBUTION_METADATA_KEY = 'montaro:attribution';

/** Stratul raster de vreme, pe sursa `WEATHER_SOURCE_ID`, cu atribuirea din configurare. */
export function weatherLayer(attribution: string): RasterLayerSpecification {
  return {
    id: WEATHER_LAYER_ID,
    type: 'raster',
    source: WEATHER_SOURCE_ID,
    paint: {
      'raster-opacity': WEATHER_OPACITY,
      'raster-fade-duration': 0,
      'raster-resampling': 'linear',
    },
    metadata: { [GROUP_METADATA_KEY]: WEATHER_GROUP, [ATTRIBUTION_METADATA_KEY]: attribution },
  };
}

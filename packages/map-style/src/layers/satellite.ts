import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Harta de satelit (#643): copia EOX Sentinel-2 cloudless 2016 pentru România (`tiles satellite`),
 * servită din R2 prin Martin. Stă peste fundal și ape, sub relief, drumuri, trasee și etichete.
 * Până la zoom 14 e harta de bază; mai aproape se estompează și harta vectorială devine principală.
 */
export const group = 'satellite';
export const SATELLITE_LAYER_ID = 'satellite';

/**
 * Atribuirea de rezervă: textul cerut de EOX pentru stratul 2016 (CC BY 4.0). Când fișierul are
 * atribuirea lui (mozaicul Sentinel-2 propriu, #644: „Contains modified Copernicus Sentinel data
 * <an>”), Martin o trimite în TileJSON și se folosește aceea, cu anul mozaicului.
 */
export const SATELLITE_ATTRIBUTION =
  'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH ' +
  '(Contains modified Copernicus Sentinel data 2016 & 2017)';

/** Textul afișat cât timp stratul e vizibil: atribuirea din TileJSON (anul mozaicului) sau cea de rezervă. */
export function satelliteAttribution(fromTiles?: string | null): string {
  const text = fromTiles?.trim();
  return text ? text : SATELLITE_ATTRIBUTION;
}

export const layers: LayerSpecification[] = [
  {
    id: SATELLITE_LAYER_ID,
    type: 'raster',
    source: 'satellite',
    layout: { visibility: 'none' },
    paint: {
      'raster-opacity': ['interpolate', ['linear'], ['zoom'], 14, 1, 16, 0.25],
      'raster-fade-duration': 150,
    },
    metadata: { [GROUP_METADATA_KEY]: group },
  },
];

export const legend: LegendEntry[] = [];

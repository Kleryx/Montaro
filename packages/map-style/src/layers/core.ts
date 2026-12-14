import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import {
  IS_ALTERNATIVE,
  KNOWN_COLOR,
  localizedName,
  markingIcon,
  peakLabel,
  poiLabel,
  trailLabel,
  markingOffset,
  trailWidth,
} from '../expressions';
import { GROUP_METADATA_KEY } from '../groups';
import type { MapPalette } from '../themes';
import type { LayerContext } from '../types';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

// Stratul din fiecare sursă (OpenMapTiles pentru `basemap`, pipeline-urile Montaro pentru restul).
const BASEMAP = 'basemap';

type Layer = LayerSpecification;

function tag<T extends Layer>(group: string, layer: T): T {
  return {
    ...layer,
    metadata: { ...(layer.metadata as object | undefined), [GROUP_METADATA_KEY]: group },
  };
}

/** Fundal, acoperirea terenului și ape: sub umbrirea reliefului. */
export function groundLayers(light: MapPalette): Layer[] {
  const { topo } = light;
  return [
    tag('basemap', {
      id: 'background',
      type: 'background',
      paint: { 'background-color': light.background },
    }),
    ...(topo
      ? [
          tag('basemap', {
            id: 'relief-color',
            type: 'color-relief',
            source: 'terrain',
            paint: {
              'color-relief-color': [
                'interpolate',
                ['linear'],
                ['elevation'],
                ...topo.elevation.flat(),
              ] as unknown as string,
            },
          } as unknown as Layer),
        ]
      : []),
    tag('basemap', {
      id: 'landcover',
      type: 'fill',
      source: BASEMAP,
      'source-layer': 'landcover',
      ...(topo ? { filter: ['in', ['get', 'subclass'], ['literal', ['forest', 'scrub', 'bare_rock', 'scree']]] } : {}),
      paint: {
        'fill-color': topo
          ? ['match', ['get', 'subclass'], 'forest', light.forest, 'scrub', topo.scrub, topo.rock]
          : ['match', ['get', 'class'], ['wood', 'forest'], light.forest, light.land],
        // Tile-urile au acoperirea terenului doar de la z7. În 3D, tile-urile din depărtare vin la
        // un zoom mai mic decât cele din față, iar harta se rupea într-o bandă verde și una albă.
        // Acoperirea apare treptat după zoom-ul camerei, deci la fel pe toată harta.
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8.5, topo?.coverOpacity ?? 1],
      },
    } as Layer),
    tag('basemap', {
      id: 'water',
      type: 'fill',
      source: BASEMAP,
      'source-layer': 'water',
      paint: { 'fill-color': light.water },
    }),
  ];
}

/** Drumuri și clădiri: peste curbele de nivel. */
export function roadAndBuildingLayers(light: MapPalette): Layer[] {
  return [
    tag('basemap', {
      id: 'roads',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 8,
      // Paths and forest tracks are drawn apart (below): white and wide, they looked like trails.
      filter: ['!', ['in', ['get', 'class'], ['literal', ['path', 'track']]]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': light.road,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2, 18, 8],
      },
    }),
    // OSM paths and forest tracks that are not Montaro trails: thin and dashed, quiet under the
    // trails, so they are not taken for routes (they cannot be clicked).
    tag('basemap', {
      id: 'roads-track',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['==', ['get', 'class'], 'track'],
      paint: {
        'line-color': '#9C8B6E',
        'line-opacity': 0.75,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, 1.4, 18, 2],
        'line-dasharray': [3, 2],
      },
    }),
    tag('basemap', {
      id: 'roads-path',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['==', ['get', 'class'], 'path'],
      paint: {
        'line-color': '#7D7466',
        'line-opacity': 0.6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 16, 1, 18, 1.6],
        'line-dasharray': [2, 2],
      },
    }),
    tag('basemap', {
      id: 'buildings',
      type: 'fill',
      source: BASEMAP,
      'source-layer': 'building',
      minzoom: 14,
      paint: { 'fill-color': light.building },
    }),
  ];
}

export function hillshadeLayers(light: MapPalette): Layer[] {
  return [
    tag('hillshade', {
      id: 'hillshade',
      type: 'hillshade',
      source: 'terrain',
      paint: {
        'hillshade-shadow-color': light.hillshade.shadow,
        'hillshade-highlight-color': light.hillshade.highlight,
        'hillshade-exaggeration': light.hillshade.exaggeration,
      },
    }),
  ];
}

export function contourLayers(light: MapPalette): Layer[] {
  return [
    tag('contours', {
      id: 'contours',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 11,
      paint: {
        'line-color': light.contour,
        'line-opacity': light.contourOpacity,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 16, 1],
      },
    }),
  ];
}

export function protectedAreaLayers(light: MapPalette): Layer[] {
  return [
    tag('protected_areas', {
      id: 'protected-areas-outline',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'park',
      paint: {
        'line-color': light.protectedArea,
        'line-width': 1.5,
        'line-dasharray': [4, 2],
      },
    }),
  ];
}

const TRAIL_SOURCE = { source: 'trails', 'source-layer': 'trail_lines' } as const;
const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;
/**
 * Trails not picked are see-through, so the map and the picked one stand out; the app draws the
 * hovered or selected trail again at full colour on top (#637).
 */
export const TRAIL_OPACITY = 0.5;

export function trailLayers(light: MapPalette): Layer[] {
  // Conturul alb se subțiază odată cu traseul în temele cu linii subțiri (scale < 1).
  const casingExtra = 2 * Math.min(1, light.trailWidthScale);
  return [
    tag('trails', {
      id: 'trails-casing',
      type: 'line',
      ...TRAIL_SOURCE,
      layout: LINE_LAYOUT,
      paint: {
        'line-color': light.trailCasing,
        'line-opacity': TRAIL_OPACITY,
        'line-width': trailWidth(casingExtra, light.trailWidthScale),
      },
    }),
    tag('trails', {
      id: 'trails-line-solid',
      type: 'line',
      ...TRAIL_SOURCE,
      filter: ['all', ['!', IS_ALTERNATIVE], KNOWN_COLOR],
      layout: LINE_LAYOUT,
      paint: {
        'line-color': light.trailLine,
        'line-opacity': TRAIL_OPACITY,
        'line-width': trailWidth(0, light.trailWidthScale),
      },
    }),
    tag('trails', {
      id: 'trails-line-other',
      type: 'line',
      ...TRAIL_SOURCE,
      filter: ['all', ['!', IS_ALTERNATIVE], ['!', KNOWN_COLOR]],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': light.trailLine,
        'line-opacity': TRAIL_OPACITY,
        'line-width': trailWidth(0, light.trailWidthScale),
        'line-dasharray': [2, 2],
      },
    }),
    tag('trails', {
      id: 'trails-line-alternative',
      type: 'line',
      ...TRAIL_SOURCE,
      filter: IS_ALTERNATIVE,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': light.trailLine,
        'line-opacity': TRAIL_OPACITY,
        'line-width': trailWidth(0, light.trailWidthScale),
        'line-dasharray': [3, 2],
      },
    }),
    tag('trails', {
      id: 'trails-marking-symbols',
      type: 'symbol',
      ...TRAIL_SOURCE,
      minzoom: 13,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'icon-image': markingIcon(),
        // Fără scalare: desenele au deja mărimea de pe ecran, așa că conturul de 1 px rămâne o singură linie clară.
        'icon-size': 1,
        'icon-allow-overlap': true,
        'icon-rotation-alignment': 'viewport',
        // The trails of a common stretch share one line (no `line-offset`, #1085); their markings
        // stand in a row across it instead of on top of each other.
        'icon-offset': markingOffset(),
      },
    }),
  ];
}

export function trailLabelLayers({ locale, palette: light }: LayerContext): Layer[] {
  return [
    tag('trail_labels', {
      id: 'trails-labels',
      type: 'symbol',
      ...TRAIL_SOURCE,
      minzoom: 14,
      layout: {
        'symbol-placement': 'line',
        'text-field': trailLabel(locale),
        'text-font': FONT,
        'text-size': 12,
        // Lângă linie, nu pe ea: altfel textul trece prin plăcuțele de marcaj și pare un al doilea contur.
        'text-offset': [0, 1.9],
      },
      paint: {
        'text-color': light.text,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    }),
  ];
}

export function trailheadLayers(light: MapPalette): Layer[] {
  const source = { source: 'trailheads', 'source-layer': 'trailheads' } as const;
  return [
    tag('trailheads', {
      id: 'trailheads-clusters',
      type: 'circle',
      ...source,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': light.cluster,
        'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 14, 100, 24],
        'circle-stroke-color': light.textHalo,
        'circle-stroke-width': 2,
      },
    }),
    tag('trailheads', {
      id: 'trailheads-cluster-count',
      type: 'symbol',
      ...source,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['to-string', ['get', 'point_count']],
        'text-font': FONT_BOLD,
        'text-size': 12,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': light.clusterText },
    }),
    tag('trailheads', {
      id: 'trailheads-points',
      type: 'symbol',
      ...source,
      filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': 'poi-trailhead', 'icon-allow-overlap': true },
    }),
  ];
}

export function poiLayers({ locale, palette: light }: LayerContext): Layer[] {
  return [
    tag('pois', {
      id: 'pois',
      type: 'symbol',
      source: 'pois',
      'source-layer': 'pois',
      minzoom: 11,
      filter: ['!=', ['get', 'category'], 'peak'],
      layout: {
        'icon-image': ['concat', 'poi-', ['get', 'category']],
        'text-field': poiLabel(locale),
        'text-font': FONT,
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 0.8],
        'text-optional': true,
      },
      paint: {
        'text-color': light.text,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    }),
    // Vârfurile: un triunghi mic și text negru, cu altitudinea dedesubt, ca pe hărțile de munte tipărite.
    tag('pois', {
      id: 'peaks',
      type: 'symbol',
      source: 'pois',
      'source-layer': 'pois',
      minzoom: 11,
      filter: ['==', ['get', 'category'], 'peak'],
      layout: {
        'icon-image': 'peak-mark',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 1],
        'text-field': peakLabel(locale) as unknown as string,
        'text-font': FONT_BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 13],
        'text-line-height': 1.1,
        // Eticheta stă deasupra triunghiului (#1087). Triunghiul are 12 px și e centrat pe punct, deci
        // urcă 6 px; 0,7 em (7,7–9,1 px la 11–13 px) lasă un mic spațiu între el și text.
        'text-anchor': 'bottom',
        'text-offset': [0, -0.7],
        'text-optional': true,
        // Vârfurile înalte (rank 1) câștigă locul în fața celor mici.
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': light.text,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    }),
  ];
}

export function placeLayers({ locale, palette: light }: LayerContext): Layer[] {
  return [
    tag('basemap', {
      id: 'places',
      type: 'symbol',
      source: BASEMAP,
      'source-layer': 'place',
      layout: {
        'text-field': localizedName(locale),
        'text-font': FONT_BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 14, 16],
      },
      paint: {
        'text-color': light.text,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    }),
  ];
}

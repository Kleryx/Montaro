import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
} from '@maplibre/maplibre-gl-style-spec';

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
import { GROUP_METADATA_KEY, POI_EXTRA_GROUPS } from '../groups';
import type { MapPalette } from '../themes';
import type { LayerContext } from '../types';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
// Vârf de cel puțin 2000 m (#1182); altitudinea lipsă se tratează ca 0.
const PEAK_HIGH: ExpressionSpecification = ['>=', ['coalesce', ['get', 'ele_m'], 0], 2000];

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
      ...(topo
        ? { filter: ['in', ['get', 'subclass'], ['literal', ['forest', 'scrub', 'heath', 'bare_rock', 'scree']]] }
        : {}),
      paint: {
        'fill-color': topo
          ? [
              'match',
              ['get', 'subclass'],
              'forest',
              light.forest,
              ['scrub', 'heath'],
              topo.scrub,
              topo.rock,
            ]
          : [
              'match',
              ['get', 'subclass'],
              ['bare_rock', 'scree'],
              light.detail.rock,
              ['scrub', 'heath'],
              light.detail.scrub,
              ['match', ['get', 'class'], ['wood', 'forest'], light.forest, light.land],
            ],
        // Tile-urile au acoperirea terenului doar de la z7. În 3D, tile-urile din depărtare vin la
        // un zoom mai mic decât cele din față, iar harta se rupea într-o bandă verde și una albă.
        // Acoperirea apare treptat după zoom-ul camerei, deci la fel pe toată harta.
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8.5, topo?.coverOpacity ?? 1],
      },
    } as Layer),
    // Mlaștini: o umplere albastră ștearsă, cu linii albastre scurte pe contur (fără icoane în sprite).
    tag('basemap', {
      id: 'landcover-wetland',
      type: 'fill',
      source: BASEMAP,
      'source-layer': 'landcover',
      minzoom: 10,
      filter: ['==', ['get', 'class'], 'wetland'],
      paint: { 'fill-color': light.detail.wetland, 'fill-opacity': 0.35 },
    }),
    tag('basemap', {
      id: 'landcover-wetland-edge',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'landcover',
      minzoom: 12,
      filter: ['==', ['get', 'class'], 'wetland'],
      paint: {
        'line-color': light.detail.wetlandLine,
        'line-opacity': 0.6,
        'line-width': 1.2,
        'line-dasharray': [1, 2],
      },
    }),
    tag('basemap', {
      id: 'water',
      type: 'fill',
      source: BASEMAP,
      'source-layer': 'water',
      paint: { 'fill-color': light.water },
    }),
  ];
}

const ROAD_MAJOR = ['motorway', 'trunk'];
const ROAD_SECONDARY = ['secondary', 'tertiary'];
const ROAD_CLASSES = [...ROAD_MAJOR, 'primary', ...ROAD_SECONDARY, 'minor', 'service'];
const AERIALWAY_SOLID = ['cable_car', 'gondola'];
const ALL_LINES: FilterSpecification = ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]];

function byRoadClass(major: unknown, primary: unknown, secondary: unknown, minor: unknown): ExpressionSpecification {
  return ['match', ['get', 'class'], ROAD_MAJOR, major, 'primary', primary, ROAD_SECONDARY, secondary, minor] as unknown as ExpressionSpecification;
}

/** Drumuri, cale ferată, transport pe cablu, abrupturi și clădiri: peste curbele de nivel. */
export function roadAndBuildingLayers(light: MapPalette): Layer[] {
  const { detail } = light;
  const railFilter: FilterSpecification = [
    'all',
    ['==', ['get', 'class'], 'rail'],
    ['in', ['get', 'subclass'], ['literal', ['rail', 'narrow_gauge']]],
  ];
  const aerialway: FilterSpecification = ['==', ['get', 'class'], 'aerialway'];
  const aerialwayWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 1.6];
  return [
    // Drumurile pe tipuri într-un singur strat: culoare și grosime după `class`. Autostrada și drumul
    // național sunt cele mai late, străzile locale cele mai subțiri; ele apar de la z12.
    tag('basemap', {
      id: 'roads',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 8,
      // Paths and forest tracks are drawn apart (below): white and wide, they looked like trails.
      filter: ['in', ['get', 'class'], ['literal', ROAD_CLASSES]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': byRoadClass(detail.roadMajor, detail.roadPrimary, detail.roadSecondary, light.road),
        // `zoom` poate fi doar intrarea unui `step`/`interpolate` de nivel superior: `match`-ul pe clasă stă în ieșiri.
        'line-opacity': ['step', ['zoom'], ['match', ['get', 'class'], ['minor', 'service'], 0, 1], 12, 1],
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          byRoadClass(1.2, 0.9, 0.6, 0.5),
          12,
          byRoadClass(2.7, 2.3, 1.7, 0.5),
          14,
          byRoadClass(3.5, 3, 2.4, 1.6),
          18,
          byRoadClass(12, 10, 8, 6),
        ],
      },
    } as Layer),
    tag('basemap', {
      id: 'roads-track',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['==', ['get', 'class'], 'track'],
      paint: {
        'line-color': detail.track,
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
        'line-color': detail.path,
        'line-opacity': 0.6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 16, 1, 18, 1.6],
        'line-dasharray': [2, 2],
      },
    }),
    // Calea ferată clasică: linie gri închis cu traverse albe alternate (linie întreruptă deasupra).
    tag('basemap', {
      id: 'rail-line',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 9,
      filter: railFilter,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': detail.rail,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 2.2, 18, 4],
      },
    } as Layer),
    tag('basemap', {
      id: 'rail-ties',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: railFilter,
      paint: {
        'line-color': detail.railTie,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.8, 14, 1.4, 18, 2.6],
        'line-dasharray': [3, 3],
      },
    } as Layer),
    // Transportul pe cablu: o linie subțire închisă la culoare cu liniuțe transversale scurte;
    // telecabina și gondola continuă, scaunele și teleschiurile punctate.
    tag('basemap', {
      id: 'aerialway-line',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', aerialway, ['in', ['get', 'subclass'], ['literal', AERIALWAY_SOLID]]],
      paint: { 'line-color': detail.aerialway, 'line-width': aerialwayWidth },
    } as Layer),
    tag('basemap', {
      id: 'aerialway-line-dashed',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', aerialway, ['!', ['in', ['get', 'subclass'], ['literal', AERIALWAY_SOLID]]]],
      paint: {
        'line-color': detail.aerialway,
        'line-width': aerialwayWidth,
        'line-dasharray': [4, 2],
      },
    } as Layer),
    tag('basemap', {
      id: 'aerialway-ticks',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: aerialway,
      paint: {
        'line-color': detail.aerialway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 16, 6],
        'line-dasharray': [0.25, 5],
      },
    } as Layer),
    // Abrupturile și crestele (liniile din `mountain_peak`): abruptul cu dinți scurți pe o parte, creasta o linie fină.
    tag('basemap', {
      id: 'cliffs-line',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'mountain_peak',
      minzoom: 13,
      filter: ['all', ALL_LINES, ['==', ['get', 'class'], 'cliff']],
      paint: { 'line-color': detail.cliff, 'line-width': 1 },
    } as Layer),
    tag('basemap', {
      id: 'cliffs-teeth',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'mountain_peak',
      minzoom: 13,
      filter: ['all', ALL_LINES, ['==', ['get', 'class'], 'cliff']],
      paint: {
        'line-color': detail.cliff,
        'line-width': 3,
        'line-offset': 2,
        'line-dasharray': [0.3, 3],
      },
    } as Layer),
    tag('basemap', {
      id: 'ridges',
      type: 'line',
      source: BASEMAP,
      'source-layer': 'mountain_peak',
      minzoom: 13,
      filter: ['all', ALL_LINES, ['==', ['get', 'class'], 'ridge']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': detail.ridge, 'line-opacity': 0.8, 'line-width': 0.8 },
    } as Layer),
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
        // Culoare necunoscută: linie ceva mai groasă, ca să rămână clară pe hartă (#1187).
        'line-width': trailWidth(0, light.trailWidthScale * 1.25),
        'line-dasharray': [3, 1.5],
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

/** Fără text lângă icoană: bariere și antene ar încărca harta. */
const POI_GROUPS_WITHOUT_TEXT = new Set(['poi_mast', 'poi_barrier']);

const POI_EXTRA_CATEGORIES: string[] = Object.values(POI_EXTRA_GROUPS).flat();

/** Un strat pentru fiecare grup nou (#1078), ca fiecare să aibă comutatorul lui. */
function extraPoiLayers({ locale, palette: light }: LayerContext): Layer[] {
  return Object.entries(POI_EXTRA_GROUPS).map(([group, categories]) =>
    tag(group, {
      id: `pois-${group}`,
      type: 'symbol',
      source: 'pois',
      'source-layer': 'pois',
      minzoom: 12,
      filter: ['in', ['get', 'category'], ['literal', [...categories]]],
      layout: {
        'icon-image': ['concat', 'poi-', ['get', 'category']],
        ...(POI_GROUPS_WITHOUT_TEXT.has(group)
          ? {}
          : {
              'text-field': poiLabel(locale),
              'text-font': FONT,
              'text-size': 12,
              'text-anchor': 'top' as const,
              'text-offset': [0, 0.8] as [number, number],
              'text-optional': true,
            }),
      },
      paint: {
        'text-color': light.text,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    } as Layer),
  );
}

export function poiLayers(context: LayerContext): Layer[] {
  const { locale, palette: light } = context;
  return [
    tag('pois', {
      id: 'pois',
      type: 'symbol',
      source: 'pois',
      'source-layer': 'pois',
      minzoom: 11,
      filter: [
        'all',
        ['!=', ['get', 'category'], 'peak'],
        ['!', ['in', ['get', 'category'], ['literal', POI_EXTRA_CATEGORIES]]],
      ],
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
        // #1182: vârfurile de peste 2000 m au text mai mare. `zoom` e doar intrarea interpolării de nivel
        // superior; `case` stă în ieșirile ei, nu invers.
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          ['case', PEAK_HIGH, 13, 10],
          15,
          ['case', PEAK_HIGH, 18, 13],
        ],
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
        // Singurul font disponibil e Noto Sans Bold, deci „îngroșarea” vârfurilor înalte vine dintr-un halo mai lat.
        'text-halo-width': ['case', PEAK_HIGH, light.textHaloWidth > 0 ? light.textHaloWidth + 0.75 : 0, light.textHaloWidth],
      },
    }),
    ...extraPoiLayers(context),
  ];
}

export function placeLayers({ locale, palette: light }: LayerContext): Layer[] {
  return [
    tag('basemap', {
      id: 'aerialway-labels',
      type: 'symbol',
      source: BASEMAP,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: ['==', ['get', 'class'], 'aerialway'],
      layout: {
        'symbol-placement': 'line',
        'text-field': localizedName(locale),
        'text-font': FONT,
        'text-size': 11,
        'text-offset': [0, 0.9],
      },
      paint: {
        'text-color': light.detail.aerialway,
        'text-halo-color': light.textHalo,
        'text-halo-width': light.textHaloWidth,
      },
    } as Layer),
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

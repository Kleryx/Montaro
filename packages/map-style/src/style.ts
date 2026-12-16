import type {
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';

import { ALL_LAYER_GROUPS, GROUP_METADATA_KEY } from './groups';
import * as alerts from './layers/alerts';
import {
  contourLayers,
  groundLayers,
  hillshadeLayers,
  placeLayers,
  poiLayers,
  protectedAreaLayers,
  roadAndBuildingLayers,
  trailLabelLayers,
  trailLayers,
} from './layers/core';
import * as hazards from './layers/hazards';
import { MASK_FADE_SOURCE, MASK_SOURCE, maskFadeSource, maskLayers, maskSource } from './layers/mask';
import * as mtb from './layers/mtb';
import * as satellite from './layers/satellite';
import * as signal from './layers/signal';
import * as slope from './layers/slope';
import * as vertical from './layers/vertical';
import * as winter from './layers/winter';
import { paletteFor } from './themes';
import type { BuildStyleOptions, LayerContext, LayerModule, LegendEntry } from './types';

const OVERLAYS_BELOW_TRAILS: LayerModule[] = [slope, mtb, winter, vertical, signal];
const OVERLAYS_ABOVE_TRAILS: LayerModule[] = [alerts, hazards];
const ALL_MODULES: LayerModule[] = [satellite, ...OVERLAYS_BELOW_TRAILS, ...OVERLAYS_ABOVE_TRAILS];
const RASTER_SOURCES = new Set(['slope', 'satellite']);

/** Straturile în ordinea cerută: fundal, teren, ape, relief, curbe, drumuri, clădiri, arii, trasee... */
function orderedLayers(context: LayerContext): LayerSpecification[] {
  const { palette } = context;
  return [
    ...groundLayers(palette),
    ...satellite.layers,
    ...hillshadeLayers(palette),
    ...contourLayers(palette),
    ...OVERLAYS_BELOW_TRAILS.flatMap((module) => module.layers),
    ...roadAndBuildingLayers(palette),
    ...protectedAreaLayers(palette),
    ...maskLayers(palette),
    ...trailLayers(palette),
    ...trailLabelLayers(context),
    ...OVERLAYS_ABOVE_TRAILS.flatMap((module) => module.layers),
    ...poiLayers(context),
    ...placeLayers(context),
  ];
}

export function groupOf(layer: LayerSpecification): string | undefined {
  const metadata = layer.metadata as Record<string, unknown> | undefined;
  const group = metadata?.[GROUP_METADATA_KEY];
  return typeof group === 'string' ? group : undefined;
}

function usesText(layer: LayerSpecification): boolean {
  return layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined;
}

function usesIcon(layer: LayerSpecification): boolean {
  return layer.type === 'symbol' && layer.layout?.['icon-image'] !== undefined;
}

/**
 * Stilul MapLibre „Outdoor”, în tema `light`, `dark` sau `sun`. Sursele `null` din `config` nu se adaugă, iar straturile
 * lor lipsesc; la fel straturile cu text sau icoane când lipsesc `glyphs` ori `sprite`.
 */
export function buildStyle(options: BuildStyleOptions): StyleSpecification {
  const { locale, config } = options;
  const enabled = new Set(options.enabledGroups ?? ALL_LAYER_GROUPS);
  const available = (id: string | undefined): boolean =>
    id === undefined || id === MASK_SOURCE || id === MASK_FADE_SOURCE || typeof config.sources[id] === 'string';

  const outsideRelief = options.outsideRelief ?? true;
  const layers = orderedLayers({ locale, palette: paletteFor(options.theme) }).filter((layer) => {
    if (!outsideRelief && 'source' in layer && layer.source === MASK_FADE_SOURCE) return false;
    const group = groupOf(layer);
    if (group !== undefined && !enabled.has(group)) return false;
    if ('source' in layer && !available(layer.source)) return false;
    if (usesText(layer) && !config.glyphs) return false;
    if (usesIcon(layer) && !config.sprite) return false;
    return true;
  });

  const sources: Record<string, SourceSpecification> = {};
  const attribution = config.attribution.join(' | ');
  for (const layer of layers) {
    if (!('source' in layer) || typeof layer.source !== 'string' || sources[layer.source]) continue;
    if (layer.source === MASK_SOURCE) {
      sources[MASK_SOURCE] = maskSource; // Inline in the style, not served by Martin.
      continue;
    }
    if (layer.source === MASK_FADE_SOURCE) {
      sources[MASK_FADE_SOURCE] = maskFadeSource;
      continue;
    }
    const url = config.sources[layer.source];
    if (typeof url !== 'string') continue;
    sources[layer.source] =
      layer.source === 'terrain'
        ? { type: 'raster-dem', url, encoding: 'terrarium', tileSize: 256 }
        : RASTER_SOURCES.has(layer.source)
          ? { type: 'raster', url, tileSize: 256 }
          : { type: 'vector', url };
  }
  // Atribuirea apare o singură dată, pe prima sursă (OSM: ODbL). Nu pe satelit: acela e ascuns
  // implicit, iar atribuirea lui (EOX) se arată doar când e vizibil.
  const first = Object.entries(sources).find(([id]) => id !== 'satellite')?.[1];
  if (first && attribution) (first as { attribution?: string }).attribution = attribution;

  return {
    version: 8,
    name: `Montaro Outdoor (${options.theme}, ${locale})`,
    metadata: { 'montaro:data_version': config.data_version },
    ...(config.sprite ? { sprite: config.sprite } : {}),
    ...(config.glyphs ? { glyphs: config.glyphs } : {}),
    sources,
    layers,
  };
}

/** Intrările de legendă ale grupurilor active, în ordinea modulelor. */
export function getLegendEntries(groups: readonly string[]): LegendEntry[] {
  const active = new Set(groups);
  return ALL_MODULES.filter((module) => active.has(module.group)).flatMap(
    (module) => module.legend,
  );
}

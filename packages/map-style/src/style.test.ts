import { expression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import {
  ALL_LAYER_GROUPS,
  buildStyle,
  getLegendEntries,
  groupOf,
  MAP_LAYER_GROUPS,
  trailOffset,
  type MapConfig,
} from './index';
import * as alerts from './layers/alerts';
import * as hazards from './layers/hazards';
import * as mtb from './layers/mtb';
import * as signal from './layers/signal';
import * as slope from './layers/slope';
import * as vertical from './layers/vertical';
import * as winter from './layers/winter';

const FULL: MapConfig = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: 'https://tiles.example.ro',
  sources: {
    basemap: 'https://tiles.example.ro/basemap',
    trails: 'https://tiles.example.ro/trails',
    trailheads: 'https://tiles.example.ro/trailheads',
    pois: 'https://tiles.example.ro/pois',
    contours: 'https://tiles.example.ro/contours',
    terrain: 'https://tiles.example.ro/terrain',
    slope: null,
    alerts: null,
    hazards: null,
    signal: null,
  },
  sprite: 'https://tiles.example.ro/sprite/montaro',
  glyphs: 'https://tiles.example.ro/font/{fontstack}/{range}',
  attribution: ['© OpenStreetMap contributors', '© OpenMapTiles'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

const ORDER = [
  'background',
  'landcover',
  'water',
  'hillshade',
  'contours',
  'roads',
  'buildings',
  'protected-areas-outline',
  'trails-casing',
  'trails-line-solid',
  'trails-line-other',
  'trails-line-alternative',
  'trails-marking-symbols',
  'trails-labels',
  'trailheads-clusters',
  'trailheads-cluster-count',
  'trailheads-points',
  'pois',
  'places',
];

const build = (config: MapConfig = FULL, locale: 'ro' | 'en' = 'ro') =>
  buildStyle({ theme: 'light', locale, config });
const ids = (config?: MapConfig) => build(config).layers.map((layer) => layer.id);

describe('validare', () => {
  it.each(['ro', 'en'] as const)('stilul %s trece validarea style-spec', (locale) => {
    expect(validateStyleMin(build(FULL, locale))).toEqual([]);
  });

  it('rămâne valid fără terrain și contours', () => {
    const config = { ...FULL, sources: { ...FULL.sources, terrain: null, contours: null } };
    const result = build(config);
    expect(validateStyleMin(result)).toEqual([]);
    expect(ids(config)).not.toContain('hillshade');
    expect(ids(config)).not.toContain('contours');
    expect(Object.keys(result.sources)).not.toContain('terrain');
    expect(Object.keys(result.sources)).not.toContain('contours');
  });

  it('fără sprite și glyphs scoate stratele cu icoane și text, dar rămâne valid', () => {
    const config = { ...FULL, sprite: null, glyphs: null };
    const result = build(config);
    expect(validateStyleMin(result)).toEqual([]);
    expect(result.sprite).toBeUndefined();
    expect(ids(config)).toContain('trails-line-solid');
    expect(ids(config)).not.toContain('trails-marking-symbols');
    expect(ids(config)).not.toContain('pois');
  });

  it('fără nicio sursă rămâne doar fundalul', () => {
    const config = { ...FULL, sources: {}, sprite: null, glyphs: null };
    expect(ids(config)).toEqual(['background']);
    expect(validateStyleMin(build(config))).toEqual([]);
  });
});

describe('structură', () => {
  it('ordinea straturilor', () => {
    expect(ids()).toEqual(ORDER);
  });

  it('fiecare strat are un grup cunoscut', () => {
    for (const layer of build().layers) {
      expect(ALL_LAYER_GROUPS, layer.id).toContain(groupOf(layer));
    }
    expect(MAP_LAYER_GROUPS).toEqual([
      'basemap',
      'hillshade',
      'contours',
      'protected_areas',
      'trails',
      'trail_labels',
      'trailheads',
      'pois',
    ]);
  });

  it('enabledGroups filtrează straturile', () => {
    const result = buildStyle({
      theme: 'light',
      locale: 'ro',
      config: FULL,
      enabledGroups: ['basemap', 'trails'],
    });
    expect(new Set(result.layers.map(groupOf))).toEqual(new Set(['basemap', 'trails']));
    expect(Object.keys(result.sources).sort()).toEqual(['basemap', 'trails']);
    expect(validateStyleMin(result)).toEqual([]);
  });

  it('atribuirea OSM apare pe sursă', () => {
    const sources = Object.values(build().sources) as { attribution?: string }[];
    expect(sources.some((s) => s.attribution?.includes('© OpenStreetMap contributors'))).toBe(true);
  });

  it('modulele stub există, sunt goale și au numele grupului', () => {
    const stubs = [mtb, winter, vertical];
    expect(stubs.map((m) => m.group)).toEqual(['mtb', 'winter', 'vertical']);
    expect(signal.group).toBe('signal');
    expect(alerts.group).toBe('alerts');
    expect(hazards.group).toBe('hazards');
    for (const stub of stubs) {
      expect(stub.layers).toEqual([]);
      expect(stub.legend).toEqual([]);
    }
    // doar `slope` (#130), `alerts` (#159), `hazards` (#161) și `signal` (#146) au legendă
    expect(getLegendEntries(ALL_LAYER_GROUPS)).toEqual([
      ...slope.legend,
      ...signal.legend,
      ...alerts.legend,
      ...hazards.legend,
    ]);
  });
});

describe('trasee', () => {
  const layer = (id: string) => {
    const found = build().layers.find((l) => l.id === id);
    if (!found) throw new Error(`lipsește ${id}`);
    return found;
  };

  it('culorile și liniile întrerupte', () => {
    const paint = (layer('trails-line-solid') as { paint: Record<string, unknown> }).paint;
    expect(JSON.stringify(paint['line-color'])).toContain('#D7263D');
    expect(JSON.stringify(paint['line-color'])).toContain('#1E5BB8');
    expect(JSON.stringify(paint['line-color'])).toContain('#E8B400');
    expect(JSON.stringify(paint['line-color'])).toContain('#6B7A70');
    const dashed = (layer('trails-line-other') as { paint: Record<string, unknown> }).paint;
    expect(dashed['line-dasharray']).toBeDefined();
    const alternative = (layer('trails-line-alternative') as { paint: Record<string, unknown> })
      .paint;
    expect(alternative['line-dasharray']).toBeDefined();
  });

  it('simbolurile de marcaj la 250 px, de la zoom 13; etichetele de la 14', () => {
    const symbols = layer('trails-marking-symbols') as {
      minzoom: number;
      layout: Record<string, unknown>;
    };
    expect(symbols.minzoom).toBe(13);
    expect(symbols.layout['symbol-spacing']).toBe(250);
    expect((layer('trails-labels') as { minzoom: number }).minzoom).toBe(14);
  });

  it('etichetele sunt în română sau engleză', () => {
    const text = (locale: 'ro' | 'en') =>
      JSON.stringify(build(FULL, locale).layers.find((l) => l.id === 'places'));
    expect(text('ro')).toContain('name:ro');
    expect(text('en')).toContain('name:en');
    expect(text('en')).toContain('name_en');
    expect(JSON.stringify(build(FULL, 'ro').layers.find((l) => l.id === 'pois'))).toContain(
      'Vârful ',
    );
  });
});

describe('line-offset', () => {
  const spec = latest.paint_line['line-offset'];
  const compiled = expression.createPropertyExpression(trailOffset(), 'paint', spec as never);
  if (compiled.result !== 'success') throw new Error('expresie invalidă');

  const offset = (zoom: number, index: number, count: number) =>
    compiled.value.evaluate({ zoom }, {
      type: 'LineString',
      properties: { offset_index: index, offset_count: count },
    } as never);

  it('un singur traseu: fără decalaj', () => {
    expect(offset(13, 0, 1)).toBeCloseTo(0);
    expect(offset(10, 0, 1)).toBeCloseTo(0);
  });

  it('două trasee: simetric în jurul liniei, cu (lățime + 1)', () => {
    expect(offset(13, 0, 2)).toBeCloseTo(-2.25);
    expect(offset(13, 1, 2)).toBeCloseTo(2.25);
    expect(offset(10, 0, 2)).toBeCloseTo(-1.5);
    expect(offset(16, 1, 2)).toBeCloseTo(3.5);
  });

  it('trei trasee: cel din mijloc rămâne pe linie', () => {
    expect(offset(13, 0, 3)).toBeCloseTo(-4.5);
    expect(offset(13, 1, 3)).toBeCloseTo(0);
    expect(offset(13, 2, 3)).toBeCloseTo(4.5);
  });
});

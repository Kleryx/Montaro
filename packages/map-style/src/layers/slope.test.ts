import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import enSlope from '../../../i18n/locales/en/map-slope.json';
import roSlope from '../../../i18n/locales/ro/map-slope.json';
import { buildStyle, getLegendEntries, groupOf, type MapConfig } from '../index';
import { group, layers, legend, SLOPE_CLASS_COLORS } from './slope';

const CONFIG: MapConfig = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: 'https://tiles.example.ro',
  sources: {
    basemap: 'https://tiles.example.ro/basemap',
    trails: 'https://tiles.example.ro/trails',
    trailheads: 'https://tiles.example.ro/trailheads',
    pois: 'https://tiles.example.ro/pois',
    contours: 'https://tiles.example.ro/contours',
    terrain: 'https://tiles.example.ro/terrain',
    slope: 'https://tiles.example.ro/slope',
    alerts: null,
    hazards: null,
    signal: null,
  },
  sprite: 'https://tiles.example.ro/sprite/montaro',
  glyphs: 'https://tiles.example.ro/font/{fontstack}/{range}',
  attribution: ['© OpenStreetMap contributors'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

const build = (config: MapConfig = CONFIG) => buildStyle({ theme: 'light', locale: 'ro', config });

function lookup(tree: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
}

describe('stratul slope', () => {
  it('este un strat raster din grupul slope, ascuns inițial, cu opacitate 0,55 de la zoom 11', () => {
    expect(group).toBe('slope');
    expect(layers).toHaveLength(1);
    const [layer] = layers;
    expect(layer).toMatchObject({
      id: 'slope',
      type: 'raster',
      source: 'slope',
      minzoom: 11,
      layout: { visibility: 'none' },
      paint: { 'raster-opacity': 0.55 },
    });
    expect(layer && groupOf(layer)).toBe('slope');
  });

  it('apare în stil, valid, doar când sursa slope există', () => {
    const style = build();
    expect(validateStyleMin(style)).toEqual([]);
    expect(style.layers.map((l) => l.id)).toContain('slope');
    expect(style.sources['slope']).toMatchObject({
      type: 'raster',
      url: 'https://tiles.example.ro/slope',
      tileSize: 256,
    });

    for (const sources of [
      { ...CONFIG.sources, slope: null },
      Object.fromEntries(Object.entries(CONFIG.sources).filter(([id]) => id !== 'slope')),
    ]) {
      const without = build({ ...CONFIG, sources });
      expect(validateStyleMin(without)).toEqual([]);
      expect(without.layers.map((l) => l.id)).not.toContain('slope');
      expect(Object.keys(without.sources)).not.toContain('slope');
    }
  });

  it('stă sub trasee și poate fi dezactivat ca grup', () => {
    const ids = build().layers.map((l) => l.id);
    expect(ids.indexOf('slope')).toBeGreaterThan(ids.indexOf('contours'));
    expect(ids.indexOf('slope')).toBeLessThan(ids.indexOf('trails-casing'));
    const off = buildStyle({
      theme: 'light',
      locale: 'ro',
      config: CONFIG,
      enabledGroups: ['basemap', 'trails'],
    });
    expect(off.layers.map((l) => l.id)).not.toContain('slope');
    expect(validateStyleMin(off)).toEqual([]);
  });
});

describe('legenda', () => {
  it('are cele 5 clase în ordine, cu culorile din pipeline, apoi nota', () => {
    expect(legend.map((entry) => entry.color)).toEqual([
      '#F2E94E',
      '#F5A623',
      '#E8452C',
      '#B31B9E',
      '#5E2CA5',
      undefined,
    ]);
    expect(Object.values(SLOPE_CLASS_COLORS)).toEqual(
      legend.slice(0, 5).map((entry) => entry.color),
    );
    expect(legend.at(-1)?.labelKey).toBe('map-slope.disclaimer');
    expect(getLegendEntries(['slope'])).toEqual(legend);
    expect(getLegendEntries(['trails'])).toEqual([]);
  });

  it.each([
    ['ro', roSlope],
    ['en', enSlope],
  ])('fiecare cheie are text în %s', (_locale, messages) => {
    for (const entry of legend) {
      const [namespace, ...rest] = entry.labelKey.split('.');
      expect(namespace).toBe('map-slope');
      expect(typeof lookup(messages, rest.join('.'))).toBe('string');
    }
  });

  it('nota spune că nu arată riscul de avalanșă', () => {
    expect(roSlope.disclaimer).toBe(
      'Unghiul pantei calculat din modelul de teren (30 m). Nu arată riscul de avalanșă.',
    );
    expect(enSlope.disclaimer).toMatch(/does not show avalanche risk/);
  });

  it('textele nu promit siguranță și nu folosesc sedilă', () => {
    const text = JSON.stringify([roSlope, enSlope]);
    expect(text).not.toMatch(/sigur|fără pericol|garantat|\bsafe\b|guaranteed/i);
    expect(text).not.toMatch(/[şţŞŢ]/);
  });
});

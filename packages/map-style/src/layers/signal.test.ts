import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import enSignal from '../../../i18n/locales/en/map-signal.json';
import roSignal from '../../../i18n/locales/ro/map-signal.json';
import { buildStyle, getLegendEntries, groupOf, type MapConfig } from '../index';
import { group, layers, legend, SIGNAL_COLORS, SIGNAL_PATTERNS } from './signal';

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
    slope: null,
    alerts: null,
    hazards: null,
    signal: 'https://tiles.example.ro/signal',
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

describe('stratul signal', () => {
  it('are straturi din grupul signal, din sursa signal, stratul signal_cells', () => {
    expect(group).toBe('signal');
    expect(layers.length).toBeGreaterThan(0);
    for (const layer of layers) {
      expect(groupOf(layer)).toBe('signal');
      expect(layer).toMatchObject({ source: 'signal', 'source-layer': 'signal_cells' });
      expect(layer.minzoom).toBe(8);
    }
  });

  it('colorează hexagoanele pe cele trei clase, cu praguri 25% și 75%', () => {
    const fill = layers.find((l) => l.id === 'signal-fill');
    expect(fill).toMatchObject({ type: 'fill' });
    const color = JSON.stringify((fill?.paint as Record<string, unknown>)['fill-color']);
    for (const value of Object.values(SIGNAL_COLORS)) expect(color).toContain(value);
    expect(new Set(Object.values(SIGNAL_COLORS)).size).toBe(3);
    const filters = ['low', 'medium', 'high'].map((cls) =>
      JSON.stringify(
        (layers.find((l) => l.id === `signal-outline-${cls}`) as { filter?: unknown } | undefined)
          ?.filter,
      ),
    );
    expect(filters[0]).toContain('25');
    expect(filters[1]).toContain('75');
    expect(filters[2]).toContain('75');
    expect(new Set(filters).size).toBe(3);
  });

  it('are un model de contur diferit pe clasă, nu doar culoare', () => {
    const patterns = Object.values(SIGNAL_PATTERNS).map((p) => JSON.stringify(p));
    expect(new Set(patterns).size).toBe(3);
    for (const cls of ['low', 'medium', 'high'] as const) {
      const outline = layers.find((l) => l.id === `signal-outline-${cls}`);
      const paint = outline?.paint as Record<string, unknown>;
      expect(paint['line-dasharray']).toEqual(SIGNAL_PATTERNS[cls] ?? undefined);
    }
  });

  it('apare în stil, valid, doar când sursa signal există', () => {
    const style = build();
    expect(validateStyleMin(style)).toEqual([]);
    const ids = style.layers.map((l) => l.id);
    for (const layer of layers) expect(ids).toContain(layer.id);
    expect(style.sources['signal']).toMatchObject({
      type: 'vector',
      url: 'https://tiles.example.ro/signal',
    });
    expect(ids.indexOf('signal-fill')).toBeLessThan(ids.indexOf('trails-casing'));

    for (const sources of [
      { ...CONFIG.sources, signal: null },
      Object.fromEntries(Object.entries(CONFIG.sources).filter(([id]) => id !== 'signal')),
    ]) {
      const without = build({ ...CONFIG, sources });
      expect(validateStyleMin(without)).toEqual([]);
      expect(without.layers.map((l) => l.id).some((id) => id.startsWith('signal-'))).toBe(false);
      expect(Object.keys(without.sources)).not.toContain('signal');
    }
  });

  it('poate fi dezactivat ca grup', () => {
    const off = buildStyle({
      theme: 'light',
      locale: 'ro',
      config: CONFIG,
      enabledGroups: ['basemap', 'trails'],
    });
    expect(off.layers.map((l) => l.id).some((id) => id.startsWith('signal-'))).toBe(false);
    expect(validateStyleMin(off)).toEqual([]);
  });
});

describe('legenda', () => {
  it('are cele trei clase în ordine, apoi nota', () => {
    expect(legend.map((entry) => entry.color)).toEqual([
      SIGNAL_COLORS.low,
      SIGNAL_COLORS.medium,
      SIGNAL_COLORS.high,
      undefined,
    ]);
    expect(legend.at(-1)?.labelKey).toBe('map-signal.disclaimer');
    expect(getLegendEntries(['signal'])).toEqual(legend);
    expect(getLegendEntries(['trails'])).toEqual([]);
  });

  it.each([
    ['ro', roSignal],
    ['en', enSignal],
  ])('fiecare cheie are text în %s', (_locale, messages) => {
    for (const entry of legend) {
      const [namespace, ...rest] = entry.labelKey.split('.');
      expect(namespace).toBe('map-signal');
      expect(typeof lookup(messages, rest.join('.'))).toBe('string');
    }
  });

  it('nota e cea din issue, în română și engleză', () => {
    expect(roSignal.disclaimer).toBe('Hartă comunitară aproximativă. Semnalul real variază.');
    expect(enSignal.disclaimer).toBe('Approximate community map. Real signal varies.');
  });

  it('legenda descrie modelul fiecărei clase în cuvinte', () => {
    expect(roSignal.classes.low).toMatch(/punctat/);
    expect(roSignal.classes.medium).toMatch(/întrerupt/);
    expect(roSignal.classes.high).toMatch(/continuu/);
    expect(enSignal.classes.low).toMatch(/dotted/);
    expect(enSignal.classes.medium).toMatch(/dashed/);
    expect(enSignal.classes.high).toMatch(/solid/);
  });

  it('textele nu promit semnal și nu folosesc sedilă', () => {
    const text = JSON.stringify([roSignal, enSignal]);
    expect(text).not.toMatch(/garantat|guaranteed|acoperire completă/i);
    expect(text).not.toMatch(/[şţŞŢ]/);
  });
});

import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import enAlerts from '../../../i18n/locales/en/alerts.json';
import roAlerts from '../../../i18n/locales/ro/alerts.json';
import { buildStyle, getLegendEntries, groupOf, type MapConfig } from '../index';
import { ALERT_COLORS, group, layers, legend } from './alerts';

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
    alerts: 'https://tiles.example.ro/alerts',
    hazards: null,
    signal: null,
  },
  sprite: 'https://tiles.example.ro/sprite/montaro',
  glyphs: 'https://tiles.example.ro/font/{fontstack}/{range}',
  attribution: ['© OpenStreetMap contributors'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

const build = (config: MapConfig = CONFIG) => buildStyle({ theme: 'light', locale: 'ro', config });
interface Loose {
  id: string;
  type: string;
  minzoom?: number;
  filter?: unknown;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
}
const byId = (id: string) => layers.find((layer) => layer.id === id) as Loose | undefined;

function lookup(tree: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
}

describe('stratul alerts', () => {
  it('are straturi doar din grupul alerts, pe sursa alerts', () => {
    expect(group).toBe('alerts');
    expect(layers.length).toBeGreaterThan(0);
    for (const layer of layers) {
      expect(groupOf(layer), layer.id).toBe('alerts');
      expect(layer).toMatchObject({ source: 'alerts', 'source-layer': 'alerts' });
    }
  });

  it('acoperă poligoane, linii întrerupte, puncte cu semn și eticheta de la zoom 12', () => {
    expect(byId('alerts-fill')).toMatchObject({ type: 'fill' });
    expect(byId('alerts-outline')).toMatchObject({ type: 'line' });
    expect(byId('alerts-lines')?.paint).toHaveProperty('line-dasharray');
    expect(byId('alerts-points')).toMatchObject({ type: 'circle' });
    expect(byId('alerts-point-icons')).toMatchObject({ type: 'symbol' });
    expect(byId('alerts-labels')).toMatchObject({ type: 'symbol', minzoom: 12 });
    expect(byId('alerts-labels')?.layout).toMatchObject({ 'text-field': ['get', 'title_ro'] });
  });

  it('hașura și conturul gros sunt doar pentru alertele critice', () => {
    const hatch = byId('alerts-hatch');
    expect(hatch).toMatchObject({ type: 'line' });
    expect(JSON.stringify(hatch?.filter)).toContain('critical');
    expect(hatch?.paint).toHaveProperty('line-dasharray');
    const width = JSON.stringify(byId('alerts-outline')?.paint);
    expect(width).toContain('"critical",4.5');
    expect(width).toContain('"warning",2.5');
  });

  it('diferențiază gravitatea prin model, nu doar prin culoare', () => {
    const sign = JSON.stringify(byId('alerts-point-icons')?.layout?.['text-field']);
    expect(sign).toContain('"!!"');
    expect(sign).toContain('"!"');
    expect(sign).toContain('"i"');
    const radius = JSON.stringify(byId('alerts-points')?.paint?.['circle-radius']);
    expect(radius).toContain('"critical",13');
    expect(radius).toContain('"warning",10');
    expect(new Set(Object.values(ALERT_COLORS)).size).toBe(3);
  });

  it('apare în stil, valid, doar când sursa alerts există', () => {
    const style = build();
    expect(validateStyleMin(style)).toEqual([]);
    const ids = style.layers.map((layer) => layer.id);
    for (const layer of layers) expect(ids).toContain(layer.id);
    expect(style.sources['alerts']).toMatchObject({
      type: 'vector',
      url: 'https://tiles.example.ro/alerts',
    });

    const without = build({ ...CONFIG, sources: { ...CONFIG.sources, alerts: null } });
    expect(validateStyleMin(without)).toEqual([]);
    expect(without.layers.map((layer) => layer.id)).not.toContain('alerts-fill');
    expect(Object.keys(without.sources)).not.toContain('alerts');
  });

  it('stă peste trasee și poate fi dezactivat ca grup', () => {
    const ids = build().layers.map((layer) => layer.id);
    expect(ids.indexOf('alerts-fill')).toBeGreaterThan(ids.indexOf('trails-casing'));
    const off = buildStyle({
      theme: 'light',
      locale: 'ro',
      config: CONFIG,
      enabledGroups: ['basemap', 'trails'],
    });
    expect(off.layers.map((layer) => layer.id)).not.toContain('alerts-fill');
    expect(validateStyleMin(off)).toEqual([]);
  });

  it('e valid și fără glyphs sau sprite (straturile cu text lipsesc)', () => {
    const style = build({ ...CONFIG, glyphs: null, sprite: null });
    expect(validateStyleMin(style)).toEqual([]);
    const ids = style.layers.map((layer) => layer.id);
    expect(ids).not.toContain('alerts-labels');
    expect(ids).toContain('alerts-fill');
  });
});

describe('legenda alerts', () => {
  it('are gravitățile critic, atenționare, informare și nota', () => {
    expect(legend.map((entry) => entry.labelKey)).toEqual([
      'alerts.legend.critical',
      'alerts.legend.warning',
      'alerts.legend.info',
      'alerts.legend.note',
    ]);
    expect(getLegendEntries(['alerts'])).toEqual(legend);
    expect(getLegendEntries(['trails'])).toEqual([]);
  });

  it.each([
    ['ro', roAlerts],
    ['en', enAlerts],
  ])('fiecare cheie are text în %s', (_locale, messages) => {
    for (const entry of legend) {
      const [namespace, ...rest] = entry.labelKey.split('.');
      expect(namespace).toBe('alerts');
      expect(typeof lookup(messages, rest.join('.'))).toBe('string');
    }
  });

  it('textele nu promit siguranță și nu folosesc sedilă', () => {
    for (const messages of [roAlerts, enAlerts]) {
      // The empty-state sentence in Romanian denies safety ("nu înseamnă că ... e sigur"); the rest never claims it.
      const text = JSON.stringify(messages).replace('Asta nu înseamnă că traseul e sigur.', '');
      expect(text).not.toMatch(/sigur|fără pericol|garantat|\bsafe\b|guaranteed/i);
      expect(text).not.toMatch(/[şţŞŢ]/);
    }
  });
});

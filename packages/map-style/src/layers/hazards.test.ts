import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import enHazards from '../../../i18n/locales/en/hazards.json';
import roHazards from '../../../i18n/locales/ro/hazards.json';
import { buildStyle, getLegendEntries, groupOf, type MapConfig } from '../index';
import { group, HAZARD_COLORS, HAZARD_TYPES, layers, legend } from './hazards';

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
    alerts: 'https://tiles.example.ro/alerts',
    hazards: 'https://tiles.example.ro/hazards',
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

describe('stratul hazards', () => {
  it('are straturi din grupul hazards, din sursa hazards', () => {
    expect(group).toBe('hazards');
    expect(layers.length).toBeGreaterThan(0);
    for (const layer of layers) {
      expect(groupOf(layer)).toBe('hazards');
      expect(layer).toMatchObject({ source: 'hazards', 'source-layer': 'hazards' });
    }
  });

  it('are icon distinct pe tip și etichetă de la zoom 13', () => {
    const icons = layers.find((l) => l.id === 'hazards-icons');
    expect(
      JSON.stringify((icons?.layout as Record<string, unknown> | undefined)?.['icon-image']),
    ).toBe(JSON.stringify(['concat', 'hazard-', ['get', 'type']]));
    const labels = layers.find((l) => l.id === 'hazards-labels');
    expect(labels).toMatchObject({ type: 'symbol', minzoom: 13 });
    const text = JSON.stringify(
      (labels?.layout as Record<string, unknown> | undefined)?.['text-field'],
    );
    for (const type of HAZARD_TYPES) expect(text).toContain(`"${type}"`);
  });

  it('are culori diferite pe tip', () => {
    expect(new Set(Object.values(HAZARD_COLORS)).size).toBe(HAZARD_TYPES.length);
  });

  it('apare în stil, valid, doar când sursa hazards există', () => {
    const style = build();
    expect(validateStyleMin(style)).toEqual([]);
    const ids = style.layers.map((l) => l.id);
    for (const layer of layers) expect(ids).toContain(layer.id);
    expect(style.sources['hazards']).toMatchObject({
      type: 'vector',
      url: 'https://tiles.example.ro/hazards',
    });
    expect(ids.indexOf('hazards-ring')).toBeGreaterThan(ids.indexOf('trails-casing'));

    const without = build({ ...CONFIG, sources: { ...CONFIG.sources, hazards: null } });
    expect(validateStyleMin(without)).toEqual([]);
    expect(without.layers.map((l) => l.id).some((id) => id.startsWith('hazards-'))).toBe(false);
    expect(Object.keys(without.sources)).not.toContain('hazards');
  });

  it('fără sprite nu are icoane, fără glyphs nu are etichete, dar rămân cercurile', () => {
    const style = build({ ...CONFIG, sprite: null, glyphs: null });
    expect(validateStyleMin(style)).toEqual([]);
    const ids = style.layers.map((l) => l.id).filter((id) => id.startsWith('hazards-'));
    expect(ids).toEqual(['hazards-ring', 'hazards-points']);
  });

  it('poate fi dezactivat ca grup', () => {
    const off = buildStyle({
      theme: 'light',
      locale: 'ro',
      config: CONFIG,
      enabledGroups: ['basemap', 'trails'],
    });
    expect(off.layers.map((l) => l.id).some((id) => id.startsWith('hazards-'))).toBe(false);
    expect(validateStyleMin(off)).toEqual([]);
  });

  it('nu folosește stilul alertelor oficiale (alte straturi, alt grup)', () => {
    expect(layers.every((l) => groupOf(l) !== 'alerts' && !l.id.startsWith('alerts'))).toBe(true);
  });
});

describe('legenda', () => {
  it('are câte un rând pe tip, cu culoare și icon, apoi nota „neverificat”', () => {
    expect(legend.slice(0, 5).map((e) => e.icon)).toEqual(HAZARD_TYPES.map((t) => `hazard-${t}`));
    expect(legend.slice(0, 5).map((e) => e.color)).toEqual(
      HAZARD_TYPES.map((t) => HAZARD_COLORS[t]),
    );
    expect(legend.at(-1)?.labelKey).toBe('hazards.unverified');
    expect(getLegendEntries(['hazards'])).toEqual(legend);
  });

  it.each([
    ['ro', roHazards],
    ['en', enHazards],
  ])('fiecare cheie are text în %s', (_locale, messages) => {
    for (const entry of legend) {
      const [namespace, ...rest] = entry.labelKey.split('.');
      expect(namespace).toBe('hazards');
      expect(typeof lookup(messages, rest.join('.'))).toBe('string');
    }
  });

  it('eticheta fixă și textele respectă regulile de produs', () => {
    expect(roHazards.unverified).toBe('Raport comunitar, neverificat');
    expect(enHazards.unverified).toBe('Community report, unverified');
    const text = JSON.stringify([roHazards, enHazards]);
    expect(text).not.toMatch(/sigur|fără pericol|garantat|\bsafe\b|guaranteed/i);
    expect(text).not.toMatch(/[şţŞŢ]/);
  });
});

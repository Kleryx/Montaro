import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import { buildStyle } from '../style';
import type { MapConfig } from '../types';
import { MAP_THEMES, MARKING_COLORS, dark, light, paletteFor, sun } from './index';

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

describe('tema light', () => {
  it.each(['ro', 'en'] as const)(
    'produce același stil ca înainte de mutarea culorilor (%s)',
    (locale) => {
      expect(buildStyle({ theme: 'light', locale, config: FULL })).toMatchSnapshot();
    },
  );
});

const THEMES = ['light', 'dark', 'sun'] as const;
const ids = (theme: (typeof THEMES)[number]): string[] =>
  buildStyle({ theme, locale: 'ro', config: FULL }).layers.map((l) => l.id);

function layer(theme: (typeof THEMES)[number], id: string): LayerSpecification {
  const found = buildStyle({ theme, locale: 'ro', config: FULL }).layers.find((l) => l.id === id);
  if (!found) throw new Error(`stratul ${id} lipsește`);
  return found;
}

/** Valorile numerice din stopurile unei expresii `interpolate` pe zoom. */
function widthStops(theme: (typeof THEMES)[number], id: string): number[] {
  const width = (layer(theme, id).paint as Record<string, unknown>)['line-width'] as unknown[];
  return width.slice(3).filter((_, i) => i % 2 === 1) as number[];
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const high = Math.max(luminance(a), luminance(b));
  const low = Math.min(luminance(a), luminance(b));
  return (high + 0.05) / (low + 0.05);
}

describe('teme', () => {
  it('sunt exact light, dark și sun', () => {
    expect([...MAP_THEMES]).toEqual(['light', 'dark', 'sun']);
  });

  it.each(THEMES)('stilul trece validarea în tema %s', (theme) => {
    for (const locale of ['ro', 'en'] as const) {
      const style = buildStyle({ theme, locale, config: FULL });
      expect(validateStyleMin(style)).toEqual([]);
    }
  });

  it('numele și ordinea straturilor sunt aceleași în toate temele', () => {
    expect(ids('dark')).toEqual(ids('light'));
    expect(ids('sun')).toEqual(ids('light'));
  });

  it('dark folosește culorile cerute', () => {
    expect(dark.background).toBe('#101915');
    expect(dark.text).toBe('#F7F8F3');
    expect(dark.textHalo).toBe('#101915');
    expect(dark.trailCasing).toBe('#101915');
    const paint = layer('dark', 'background').paint as Record<string, unknown>;
    expect(paint['background-color']).toBe('#101915');
  });

  it('sun are fundal alb, text negru cu halo alb de 2 px și contur negru al traseelor', () => {
    expect(sun.background).toBe('#FFFFFF');
    expect(sun.text).toBe('#000000');
    expect(sun.textHalo).toBe('#FFFFFF');
    expect(sun.textHaloWidth).toBe(2);
    expect(sun.trailCasing).toBe('#000000');
    const labels = layer('sun', 'trails-labels').paint as Record<string, unknown>;
    expect(labels['text-halo-width']).toBe(2);
  });

  it('sun are lățimile de traseu cu 50% mai mari decât light', () => {
    for (const id of ['trails-line-solid', 'trails-line-other', 'trails-line-alternative']) {
      const base = widthStops('light', id);
      const wide = widthStops('sun', id);
      expect(base.length).toBeGreaterThan(0);
      wide.forEach((value, i) => expect(value).toBeCloseTo((base[i] ?? NaN) * 1.5, 10));
    }
  });

  it('sun limitează umbrirea reliefului la opacitatea 0,3', () => {
    const paint = layer('sun', 'hillshade').paint as Record<string, unknown>;
    expect(paint['hillshade-exaggeration']).toBeLessThanOrEqual(0.3);
    expect(light.hillshade.exaggeration).toBe(0.35);
  });

  it.each([
    ['dark', dark],
    ['sun', sun],
  ] as const)('contrastul etichetă/fundal în %s e de cel puțin 7:1', (_name, palette) => {
    for (const ground of [
      palette.background,
      palette.land,
      palette.forest,
      palette.water,
      palette.building,
    ]) {
      expect(contrast(palette.text, ground)).toBeGreaterThanOrEqual(7);
    }
    expect(contrast(palette.clusterText, palette.cluster)).toBeGreaterThanOrEqual(7);
  });

  it('culorile de marcaj sunt identice în toate temele', () => {
    const colors = (theme: (typeof THEMES)[number]): unknown =>
      (layer(theme, 'trails-line-solid').paint as Record<string, unknown>)['line-color'];
    expect(colors('dark')).toEqual(colors('light'));
    expect(colors('sun')).toEqual(colors('light'));
    expect(JSON.stringify(colors('light'))).toContain(MARKING_COLORS.red);
    expect(paletteFor('sun')).toBe(sun);
  });
});

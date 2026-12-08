import { describe, expect, it } from 'vitest';

import { metersPerPixel } from '@/features/map/scale';

import {
  groundMetersPerCssPx,
  mmToCssPx,
  pageLayout,
  PRINT_PIXEL_RATIO,
  scaleBar,
  zoomForScale,
} from '../scale';

describe('zoomForScale', () => {
  it('gives zoom ≈ 13.03 for 1:25.000 at latitude 45°', () => {
    // 1 CSS px = 25.4 / 96 mm on paper = 6.6146 m on the ground at 1:25.000.
    expect(groundMetersPerCssPx(25_000)).toBeCloseTo(6.614583, 6);
    const zoom = zoomForScale(25_000, 45);
    expect(zoom).toBeCloseTo(13.0305, 3);
    // Cross-check with the map's own metres-per-pixel formula.
    expect(metersPerPixel(45, zoom)).toBeCloseTo(6.614583, 6);
  });

  it('is one zoom level lower at 1:50.000', () => {
    expect(zoomForScale(50_000, 45)).toBeCloseTo(zoomForScale(25_000, 45) - 1, 10);
  });

  it('grows towards the poles, where Mercator stretches the map', () => {
    expect(zoomForScale(25_000, 47)).toBeLessThan(zoomForScale(25_000, 44));
    expect(metersPerPixel(47, zoomForScale(25_000, 47))).toBeCloseTo(6.614583, 6);
  });
});

describe('pageLayout', () => {
  it('places the map inside A4 portrait and landscape', () => {
    const portrait = pageLayout('portrait');
    expect(portrait.page).toEqual({ width: 210, height: 297 });
    expect(portrait.map.x + portrait.map.width).toBeLessThanOrEqual(210);
    expect(portrait.map.y + portrait.map.height).toBeLessThanOrEqual(297);
    const landscape = pageLayout('landscape');
    expect(landscape.page).toEqual({ width: 297, height: 210 });
    expect(landscape.map.width).toBeGreaterThan(landscape.map.height);
  });

  it('sizes the map container at paper size, drawn at 300 DPI', () => {
    const { map, mapPx } = pageLayout('portrait');
    expect(mapPx.width).toBe(Math.round(mmToCssPx(map.width)));
    expect(mmToCssPx(25.4)).toBeCloseTo(96, 10);
    expect(PRINT_PIXEL_RATIO).toBeCloseTo(300 / 96, 10);
    // 300 DPI: 190 mm wide is about 2244 device pixels.
    expect(Math.round((mapPx.width * PRINT_PIXEL_RATIO) / 10) * 10).toBe(2240);
  });
});

describe('scaleBar', () => {
  it('is 4 cm long at both scales', () => {
    expect(scaleBar(25_000)).toEqual({ meters: 1000, mm: 40 });
    expect(scaleBar(50_000)).toEqual({ meters: 2000, mm: 40 });
  });
});

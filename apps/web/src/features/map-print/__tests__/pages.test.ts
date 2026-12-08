import { describe, expect, it } from 'vitest';

import { MAX_PAGES, PAGE_OVERLAP, planPages } from '../pages';
import { groundMetersPerCssPx, pageLayout } from '../scale';

/** Metres along the parallel per degree of longitude at 45° (spherical Mercator radius). */
const M_PER_DEG_LON_45 = ((2 * Math.PI * 6_378_137) / 360) * Math.cos(Math.PI / 4);

/** A synthetic straight trail going east along latitude 45° for `km` kilometres. */
function eastward(km: number): number[][][] {
  const start = 25;
  const end = start + (km * 1000) / M_PER_DEG_LON_45;
  const points: number[][] = [];
  for (let i = 0; i <= 20; i += 1) points.push([start + ((end - start) * i) / 20, 45]);
  return [points];
}

describe('planPages', () => {
  it('fits a short trail on one page', () => {
    const plan = planPages(eastward(2), 25_000, 'portrait');
    expect(plan.kind).toBe('ok');
    if (plan.kind !== 'ok') return;
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0]?.center[1]).toBeCloseTo(45, 6);
  });

  it('splits an 8 km trail at 1:25.000 into 2 portrait pages that overlap by 10%', () => {
    const plan = planPages(eastward(8), 25_000, 'portrait');
    expect(plan.kind).toBe('ok');
    if (plan.kind !== 'ok') return;
    expect(plan.pages).toHaveLength(2);
    const [a, b] = plan.pages;
    const meters = ((b?.center[0] ?? 0) - (a?.center[0] ?? 0)) * M_PER_DEG_LON_45;
    const width = pageLayout('portrait').mapPx.width;
    // The centres are 90% of a page apart.
    expect(meters / groundMetersPerCssPx(25_000)).toBeCloseTo(width * (1 - PAGE_OVERLAP), 0);
  });

  it('needs fewer pages in landscape for a trail going east', () => {
    const portrait = planPages(eastward(6), 25_000, 'portrait');
    const landscape = planPages(eastward(6), 25_000, 'landscape');
    expect(portrait.kind === 'ok' && portrait.pages.length).toBe(2);
    expect(landscape.kind === 'ok' && landscape.pages.length).toBe(1);
  });

  it('gives 5 pages for 20 km at 1:25.000 and 3 at 1:50.000', () => {
    const large = planPages(eastward(20), 25_000, 'portrait');
    const small = planPages(eastward(20), 50_000, 'portrait');
    expect(large.kind === 'ok' && large.pages.length).toBe(5);
    expect(small.kind === 'ok' && small.pages.length).toBe(3);
  });

  it(`refuses more than ${MAX_PAGES} pages`, () => {
    const plan = planPages(eastward(30), 25_000, 'portrait');
    expect(plan).toEqual({ kind: 'too-long', count: 7 });
    const smaller = planPages(eastward(30), 50_000, 'portrait');
    expect(smaller.kind === 'ok' && smaller.pages.length).toBe(4);
    expect(planPages(eastward(80), 50_000, 'portrait').kind).toBe('too-long');
  });

  it('keeps only the pages the trail crosses', () => {
    // A diagonal: the grid is 3 × 2 pages, but the corners away from the line are left out.
    const km = 10;
    const dLon = (km * 1000) / M_PER_DEG_LON_45;
    const dLat = (km * 1000) / 111_320 / Math.SQRT2;
    const parts = [
      Array.from({ length: 41 }, (_, i) => [25 + (dLon * i) / 40, 45 - (dLat * i) / 40]),
    ];
    const plan = planPages(parts, 25_000, 'portrait');
    expect(plan.kind).toBe('ok');
    if (plan.kind !== 'ok') return;
    expect(plan.pages.length).toBeGreaterThanOrEqual(2);
    expect(plan.pages.length).toBeLessThan(6);
  });

  it('reports a trail without geometry', () => {
    expect(planPages([], 25_000, 'portrait')).toEqual({ kind: 'no-geometry' });
    expect(planPages([[]], 25_000, 'portrait')).toEqual({ kind: 'no-geometry' });
  });
});

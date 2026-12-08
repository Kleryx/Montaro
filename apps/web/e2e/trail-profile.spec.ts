import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const full = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'poiana-cabana-exemplu',
  name: 'Poiana Izvoarelor – Cabana Exemplu',
  from_name: 'Poiana Izvoarelor',
  to_name: 'Cabana Exemplu',
  ref: null,
  activity: 'hiking',
  marking: { shape: 'stripe', color: 'red', raw: 'red:white:red_bar' },
  length_m: 9800,
  ascent_m: 1100,
  descent_m: 150,
  duration_s: 14400,
  effort: 3,
  sac_scale_max: 'T2',
  is_loop: false,
  start: { type: 'Point', coordinates: [25.45, 45.4] },
  bbox: [25.45, 45.4, 25.47, 45.42],
  areas: [{ id: 'a1', kind: 'massif', name: 'Munții Exemplu' }],
  status: 'active',
  description: 'Un traseu descris în OpenStreetMap.',
  website: null,
  operator: null,
  network: null,
  min_ele_m: 820,
  max_ele_m: 1960,
  duration_reverse_s: 9000,
  direction_confidence: 'high',
  osm_direction_reversed: false,
  gaps: { count: 2, length_m: 340 },
  geometry: {
    type: 'MultiLineString',
    coordinates: [
      [
        [25.45, 45.4],
        [25.455, 45.405],
      ],
      [
        [25.46, 45.41],
        [25.47, 45.42],
      ],
    ],
  },
  pois: [
    {
      id: 'p1',
      category: 'alpine_hut',
      name: 'Cabana Exemplu',
      ele_m: 1650,
      distance_along_m: 4200,
      distance_from_trail_m: 35,
      geometry: { type: 'Point', coordinates: [25.47, 45.42] },
    },
  ],
  stages: [],
  parent: null,
  source: {
    type: 'osm',
    osm_type: 'relation',
    osm_id: 123456,
    osm_url: 'https://www.openstreetmap.org/relation/123456',
    osm_timestamp: '2026-11-30T10:00:00Z',
    imported_at: '2026-12-07T03:10:00Z',
  },
  attribution: [
    '© OpenStreetMap contributors (ODbL)',
    'Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved',
  ],
  tags: { dog: 'leashed', wheelchair: null },
};

const TILES = 'https://tiles.montaro.test';
const MAP_CONFIG = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: TILES,
  sources: {
    basemap: `${TILES}/basemap.json`,
    trails: null,
    trailheads: null,
    pois: null,
    contours: null,
    terrain: null,
    slope: null,
    alerts: null,
    hazards: null,
    signal: null,
  },
  sprite: null,
  glyphs: null,
  attribution: ['© OpenStreetMap contributors'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

const PROFILE = {
  direction: 'forward',
  sample_interval_m: 500,
  distances_m: [0, 500, 1000, 1500, 2000, 2500, 3000],
  elevations_m: [820, 900, 1100, 1300, null, 1700, 1960],
  parts: [
    { start_index: 0, end_index: 3 },
    { start_index: 4, end_index: 6 },
  ],
  ascent_m: 1140,
  descent_m: 0,
  steepest: [{ start_m: 1000, end_m: 1200, grade_pct: 40 }],
};
const REVERSE = {
  ...PROFILE,
  direction: 'reverse',
  elevations_m: [1960, 1700, null, 1300, 1100, 900, 820],
  ascent_m: 0,
  descent_m: 1140,
};

/** The API is simulated: the trail, its profile (with the requested directions) and the map. */
async function mockApi(page: Page, profile: { status: number; json: unknown } | 'by-direction') {
  const requested: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/map/config')) return route.fulfill({ json: MAP_CONFIG });
    if (url.pathname.endsWith('/profile')) {
      const direction = url.searchParams.get('direction') ?? '';
      requested.push(direction);
      if (profile === 'by-direction') {
        return route.fulfill({ json: direction === 'reverse' ? REVERSE : PROFILE });
      }
      return route.fulfill(profile);
    }
    if (url.pathname.startsWith('/api/v1/trails/')) return route.fulfill({ json: full });
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    });
  });
  await page.route(`${TILES}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.json')) {
      return route.fulfill({
        json: {
          tilejson: '3.0.0',
          tiles: [`${TILES}/basemap/{z}/{x}/{y}.pbf`],
          minzoom: 0,
          maxzoom: 14,
        },
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' });
  });
  return requested;
}

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390 px', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('profilul: tastatură, tabel la 500 m, sens invers și axe', async ({ page }) => {
      const requested = await mockApi(page, 'by-direction');
      await page.goto(`/trails/${full.slug}`);

      const heading = page.getByRole('heading', { name: 'Profil de altitudine' });
      await expect(heading).toBeVisible();
      const chart = page.getByTestId('elevation-chart');
      await expect(chart).toBeVisible();
      // The gap splits the line in two.
      expect(
        ((await page.getByTestId('elevation-line').getAttribute('d')) ?? '').match(/M/g),
      ).toHaveLength(2);
      await expect(page.getByTestId('steepest-section')).toContainText('+40%');

      await chart.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('cursor-readout')).toContainText(
        'Distanță 30 m, altitudine 820 m',
      );

      const toggle = page.getByRole('button', { name: 'Vezi ca tabel' });
      const box = await toggle.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      await toggle.click();
      await expect(page.getByRole('row')).toHaveCount(8); // header + 7 rows, one every 500 m
      await expect(page.getByRole('row').nth(5)).toContainText('2,0 km');
      await expect(page.getByRole('row').nth(5)).toContainText('necunoscut');

      await page.getByRole('button', { name: 'Inversează sensul' }).click();
      await expect.poll(() => requested).toContain('reverse');

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  });
}

test('409 profile_not_ready arată mesajul', async ({ page }) => {
  await mockApi(page, {
    status: 409,
    json: { error: { code: 'profile_not_ready', message: 'Not ready.', details: {} } },
  });
  await page.goto(`/trails/${full.slug}`);
  await expect(page.getByText('Profilul de altitudine nu e disponibil încă.')).toBeVisible();
});

test('eroarea arată mesajul și „Reîncearcă”', async ({ page }) => {
  await mockApi(page, {
    status: 500,
    json: { error: { code: 'internal_error', message: 'Boom.', details: {} } },
  });
  await page.goto(`/trails/${full.slug}`);
  await expect(page.getByText('Profilul de altitudine nu a putut fi încărcat.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reîncearcă' }).last()).toBeVisible();
});

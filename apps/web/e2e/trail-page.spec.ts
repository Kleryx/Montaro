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

const GPX = '<?xml version="1.0"?><gpx version="1.1" creator="Montaro"></gpx>';

function unauthorized() {
  return {
    status: 401,
    json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
  };
}

/** The API is simulated: the trail, the map configuration and the GPX file. */
async function mockApi(page: Page, trailResponse: { status: number; json: unknown }) {
  const gpxRequests: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/map/config')) return route.fulfill({ json: MAP_CONFIG });
    if (url.includes('/gpx')) {
      gpxRequests.push(new URL(url).search);
      return route.fulfill({
        status: 200,
        contentType: 'application/gpx+xml',
        headers: { 'Content-Disposition': 'attachment; filename="traseu.gpx"' },
        body: GPX,
      });
    }
    if (url.includes('/api/v1/trails/')) return route.fulfill(trailResponse);
    return route.fulfill(unauthorized());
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
  return gpxRequests;
}

async function checkAxe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

async function checkPage(page: Page) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Poiana Izvoarelor – Cabana Exemplu' }),
  ).toBeVisible();
  await expect(
    page.getByText('În OpenStreetMap, traseul are 2 întreruperi (340 m).'),
  ).toBeVisible();
  await expect(page.getByText(/Niciun traseu nu este garantat sigur/)).toBeVisible();
  await expect(page.getByText('© OpenStreetMap contributors (ODbL)')).toBeVisible();

  const stat = (label: string) => page.getByText(label, { exact: true }).locator('..');
  await expect(stat('Urcare')).toContainText('1.100');
  await expect(stat('Durată estimată')).toContainText('4 h 0 min');
  const reverse = page.getByRole('button', { name: 'Inversează sensul' });
  await reverse.click();
  await expect(reverse).toHaveAttribute('aria-pressed', 'true');
  await expect(stat('Urcare')).toContainText('150');
  await expect(stat('Coborâre')).toContainText('1.100');
  await expect(stat('Durată estimată')).toContainText('2 h 30 min');
}

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390 px', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('încărcare, inversarea sensului, descărcare GPX și axe', async ({ page }) => {
      const gpxRequests = await mockApi(page, { status: 200, json: full });
      await page.goto(`/trails/${full.slug}`);
      await checkPage(page);

      // The map region exists and fills the top 40% of the screen on a phone.
      const map = page.getByRole('region', { name: 'Hartă' });
      await expect(map).toBeVisible();
      if (viewport.width < 768) {
        const box = await map.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(viewport.height * 0.3);
        expect(box?.height).toBeLessThanOrEqual(viewport.height * 0.45);
      }

      // The GPX link follows the chosen direction (reversed above).
      const gpx = page.getByRole('link', { name: 'GPX' });
      await expect(gpx).toHaveAttribute(
        'href',
        /\/api\/v1\/trails\/poiana-cabana-exemplu\/gpx\?direction=reverse$/,
      );
      const box = await gpx.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      const [download] = await Promise.all([page.waitForEvent('download'), gpx.click()]);
      expect(download.suggestedFilename()).toBe('traseu.gpx');
      expect(gpxRequests).toEqual(['?direction=reverse']);

      await checkAxe(page);
    });
  });
}

test('410 arată mesajul de retragere, fără statistici', async ({ page }) => {
  await mockApi(page, {
    status: 410,
    json: {
      error: {
        code: 'trail_retired',
        message: 'Retired.',
        details: {
          retired_at: '2026-11-02T08:00:00Z',
          name: 'Traseu vechi',
          osm_url: 'https://www.openstreetmap.org/relation/9',
        },
      },
    },
  });
  await page.goto('/trails/vechi');
  await expect(
    page.getByText('Acest traseu a fost retras din OpenStreetMap la 2 noiembrie 2026.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Vezi în OpenStreetMap' })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/relation/9',
  );
  await expect(page.getByText('Lungime', { exact: true })).toHaveCount(0);
  await checkAxe(page);
});

test('404 arată pagina „nu există”', async ({ page }) => {
  await mockApi(page, {
    status: 404,
    json: { error: { code: 'not_found', message: 'Not found.', details: {} } },
  });
  await page.goto('/trails/lipsa');
  await expect(page.getByRole('heading', { name: 'Acest traseu nu există.' })).toBeVisible();
  await checkAxe(page);
});

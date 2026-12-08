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

function alert(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    type: 'closure',
    severity: 'info',
    title: { ro: `Titlu ${id}`, en: `Title ${id}` },
    body: { ro: `Text ${id}`, en: `Body ${id}` },
    source: { name: 'Parcul Exemplu', url: 'https://parc.example.ro/alerta' },
    published_at: '2026-11-01T10:00:00Z',
    valid_from: '2026-11-01T10:00:00Z',
    valid_until: null,
    geometry: { type: 'Point', coordinates: [25.45, 45.4] },
    trail_ids: [],
    area_ids: [],
    recurrence: null,
    updated_at: '2026-11-01T10:00:00Z',
    ...over,
  };
}

const CRITICAL = alert('critic', {
  type: 'avalanche',
  severity: 'critical',
  title: { ro: 'Risc de avalanșă pe creastă', en: 'Avalanche risk on the ridge' },
  body: { ro: 'Accesul pe creastă este restricționat.', en: 'Access to the ridge is restricted.' },
  source: { name: 'Salvamont Exemplu', url: 'https://salvamont.example.ro/avalansa' },
  published_at: '2026-12-01T08:00:00Z',
  valid_until: '2099-03-31T20:00:00Z',
});
const INFO = alert('info', { type: 'weather', severity: 'info' });

/** The API is simulated: the trail, the map configuration (no map tiles needed) and the alerts. */
async function mockApi(page: Page, alerts: unknown[]) {
  const requests: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/map/config')) return route.fulfill({ json: MAP_CONFIG });
    if (url.includes('/api/v1/alerts')) {
      requests.push(new URL(url).search);
      return route.fulfill({ json: { items: alerts } });
    }
    if (url.includes('/api/v1/trails/')) return route.fulfill({ json: full });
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
  return requests;
}

async function checkAxe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('pagina traseului arată bannerul cu alerta critică, sursa și data', async ({ page }) => {
  const requests = await mockApi(page, [INFO, CRITICAL]);
  await page.goto(`/trails/${full.slug}`);

  const cards = page.getByTestId('alert-card');
  await expect(cards).toHaveCount(2);
  // Most severe first, with the word (not only colour), type, source link and publication date.
  const critical = cards.first();
  await expect(critical).toHaveAttribute('data-severity', 'critical');
  await expect(critical).toContainText('Critic');
  await expect(critical).toContainText('Avalanșă');
  await expect(
    critical.getByRole('heading', { name: 'Risc de avalanșă pe creastă' }),
  ).toBeVisible();
  await expect(critical).toContainText('Accesul pe creastă este restricționat.');
  await expect(critical.getByRole('link', { name: 'Salvamont Exemplu' })).toHaveAttribute(
    'href',
    'https://salvamont.example.ro/avalansa',
  );
  await expect(critical).toContainText('Publicat:');
  await expect(critical).toContainText('până la');
  await expect(cards.nth(1)).toHaveAttribute('data-severity', 'info');
  expect(requests.some((search) => search.includes(`trail_slug=${full.slug}`))).toBe(true);

  await checkAxe(page);
});

test('pagina traseului fără alerte arată textul mic', async ({ page }) => {
  await mockApi(page, []);
  await page.goto(`/trails/${full.slug}`);
  await expect(
    page.getByText(
      'Nu avem alerte oficiale pentru acest traseu. Asta nu înseamnă că traseul e sigur.',
    ),
  ).toBeVisible();
  await expect(page.getByTestId('alert-card')).toHaveCount(0);
});

test('/safety/alerts listează alertele și filtrează pe tip', async ({ page }) => {
  await mockApi(page, [INFO, CRITICAL]);
  await page.goto('/safety/alerts');
  await expect(page.getByRole('heading', { level: 1, name: 'Alerte oficiale' })).toBeVisible();
  await expect(page.getByTestId('alert-card')).toHaveCount(2);

  await page.getByRole('button', { name: /Avalanșă/ }).click();
  await expect(page.getByTestId('alert-card')).toHaveCount(1);
  await expect(page.getByText('Risc de avalanșă pe creastă')).toBeVisible();
  await page.getByRole('button', { name: /Toate tipurile/ }).click();
  await expect(page.getByTestId('alert-card')).toHaveCount(2);
});

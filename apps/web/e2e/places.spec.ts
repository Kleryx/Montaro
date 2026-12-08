import { expect, test } from '@playwright/test';

const fixture = {
  id: '5b0e7f3a-1c2d-4e6f-8a9b-0c1d2e3f4a5b',
  category: 'alpine_hut',
  name: 'Cabana Exemplu',
  ele_m: 1650,
  geometry: {
    type: 'Point',
    coordinates: [25.47, 45.42],
  },
  facts: {
    opening_hours: 'Mo-Su 08:00-20:00',
    website: 'https://exemplu.ro',
    phone: null,
    capacity: null,
    drinking_water: null,
  },
  areas: [
    {
      id: 'a1',
      kind: 'county',
      name: 'Brașov',
    },
  ],
  trails: [
    {
      trail: {
        id: 't1',
        slug: 'busteni-omu',
        name: 'Bușteni – Vârful Omu',
        marking: {
          shape: 'stripe',
          color: 'red',
        },
        length_m: 9800,
      },
      distance_from_trail_m: 35,
    },
  ],
  source: {
    osm_type: 'node',
    osm_id: 1,
    osm_url: 'https://www.openstreetmap.org/node/1',
  },
  attribution: ['© OpenStreetMap contributors (ODbL)'],
};

const TILES = 'https://tiles.montaro.test';

const MAP_CONFIG = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: TILES,
  sources: {
    basemap: `${TILES}/basemap.json`,
    trails: `${TILES}/trails.json`,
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
  attribution: ['© OpenStreetMap contributors', '© OpenMapTiles'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

test('pagina unei cabane din fixture: fapte, text fix, trasee și atribuire', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/pois/')) return route.fulfill({ json: fixture });
    if (url.includes('/api/v1/map/config')) return route.fulfill({ json: MAP_CONFIG });
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    });
  });
  await page.route(`${TILES}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.json')) {
      const name = url.pathname.split('/').pop()?.replace('.json', '') ?? 'source';
      return route.fulfill({
        json: {
          tilejson: '3.0.0',
          tiles: [`${TILES}/${name}/{z}/{x}/{y}.pbf`],
          minzoom: 0,
          maxzoom: 14,
        },
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' });
  });

  await page.goto(`/places/${fixture.id}`);

  await expect(page.getByRole('heading', { level: 1, name: 'Cabana Exemplu' })).toBeVisible();
  await expect(page.getByText('Cabană', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Programul și locurile disponibile se confirmă direct cu cabana.'),
  ).toBeVisible();
  await expect(page.getByText('Mo-Su 08:00-20:00')).toBeVisible();
  // Phone, capacity and drinking water are missing in the fixture.
  await expect(page.getByText('necunoscut', { exact: true })).toHaveCount(3);
  await expect(page.getByText('Brașov')).toBeVisible();
  const trail = page.getByRole('link', { name: /Bușteni – Vârful Omu/ });
  await expect(trail).toHaveAttribute('href', /\/trails\/busteni-omu$/);
  await expect(trail).toContainText('bandă roșie');
  await expect(page.getByText(/© OpenStreetMap contributors/).first()).toBeVisible();
});

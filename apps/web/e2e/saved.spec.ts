import { expect, type Page, test } from '@playwright/test';

const TILES = 'https://tiles.montaro.test';
const TRAIL_ID = '11111111-1111-4111-8111-111111111111';
const SLUG = 'poiana-cabana-exemplu';
const NAME = 'Poiana Izvoarelor – Cabana Exemplu';

const SUMMARY = {
  id: TRAIL_ID,
  slug: SLUG,
  name: NAME,
  from_name: 'Poiana Izvoarelor',
  to_name: 'Cabana Exemplu',
  ref: null,
  activity: 'hiking',
  marking: { shape: 'stripe', color: 'red', raw: null },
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
};

const DETAIL = {
  ...SUMMARY,
  description: null,
  website: null,
  operator: null,
  network: null,
  min_ele_m: 820,
  max_ele_m: 1960,
  duration_reverse_s: 9000,
  direction_confidence: 'high',
  osm_direction_reversed: false,
  gaps: { count: 0, length_m: 0 },
  geometry: {
    type: 'MultiLineString',
    coordinates: [
      [
        [25.45, 45.4],
        [25.455, 45.405],
      ],
    ],
  },
  pois: [],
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
  attribution: ['© OpenStreetMap contributors (ODbL)'],
  tags: { dog: null, wheelchair: null },
};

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

const unauthorized = {
  status: 401,
  json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
};

/** Simulated API holding the user's saved trail ids; `signedIn: false` answers `401`. */
async function mockApi(page: Page, options: { signedIn: boolean }) {
  const saved = new Set<string>();
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/map/config') return route.fulfill({ json: MAP_CONFIG });
    if (path === `/trails/${SLUG}`) return route.fulfill({ json: DETAIL });
    if (path.startsWith('/me/saved-trails')) {
      if (!options.signedIn) return route.fulfill(unauthorized);
      if (path === '/me/saved-trails/ids') return route.fulfill({ json: { ids: [...saved] } });
      if (path === `/me/saved-trails/${TRAIL_ID}`) {
        if (request.method() === 'PUT') saved.add(TRAIL_ID);
        if (request.method() === 'DELETE') saved.delete(TRAIL_ID);
        return route.fulfill({ status: 204 });
      }
      if (path === '/me/saved-trails') {
        const items = saved.has(TRAIL_ID)
          ? [{ trail: SUMMARY, saved_at: '2026-12-08T10:00:00Z' }]
          : [];
        return route.fulfill({ json: { items, next_cursor: null } });
      }
    }
    return route.fulfill(unauthorized);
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
}

test('salvare pe pagina traseului → apare în Salvate → eliminare', async ({ page }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/trails/${SLUG}`);
  await page.getByRole('button', { name: 'Salvează' }).click();
  await expect(page.getByRole('button', { name: 'Salvat' })).toBeVisible();

  await page.goto('/saved');
  const card = page.getByRole('article', { name: NAME });
  await expect(card).toBeVisible();

  await card.getByRole('button', { name: `Elimină din salvate: ${NAME}` }).click();
  await page
    .getByRole('dialog', { name: 'Elimini traseul din salvate?' })
    .getByRole('button', { name: 'Elimină' })
    .click();
  await expect(page.getByText('Nu ai salvat încă niciun traseu.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Explorează trasee' })).toBeVisible();
});

test('utilizatorul anonim e trimis la autentificare cu next corect', async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto(`/trails/${SLUG}`);
  await page.getByRole('button', { name: 'Salvează' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/login\\?next=${encodeURIComponent(`/trails/${SLUG}`)}`),
  );
});

test('anonimul pe /saved vede mesajul și butonul de autentificare', async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto('/saved');
  await expect(page.getByText('Intră în cont ca să salvezi trasee.')).toBeVisible();
  await page.getByRole('link', { name: 'Intră în cont' }).last().click();
  await expect(page).toHaveURL(/\/login\?next=%2Fsaved|\/login\?next=\/saved/);
});

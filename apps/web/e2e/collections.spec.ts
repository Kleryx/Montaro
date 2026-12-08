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

const OTHER = {
  ...SUMMARY,
  id: '22222222-2222-4222-8222-222222222222',
  slug: 'valea-exemplu',
  name: 'Valea Exemplu',
};

const OWNER = { id: 'u1', display_name: 'Ana Pop' };
const NOW = '2026-12-08T10:00:00Z';

interface Stored {
  id: string;
  name: string;
  visibility: 'private' | 'link' | 'public';
  items: Array<{ type: 'trail'; id: string }>;
}

const KNOWN = new Map([
  [SUMMARY.id, SUMMARY],
  [OTHER.id, OTHER],
]);

/** Simulated API holding the user's collections. */
async function mockApi(page: Page, initial: Stored[] = []) {
  const stored = new Map(initial.map((c) => [c.id, c]));
  const summary = (c: Stored, contains?: string | null) => ({
    id: c.id,
    name: c.name,
    description: null,
    visibility: c.visibility,
    item_count: c.items.length,
    contains: contains ? c.items.some((i) => i.id === contains) : null,
    created_at: NOW,
    updated_at: NOW,
  });
  const detail = (c: Stored) => ({
    ...summary(c),
    owner: OWNER,
    items: c.items.map((item, position) => ({
      type: 'trail',
      id: item.id,
      position,
      trail: KNOWN.get(item.id),
      plan: null,
    })),
  });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/map/config') return route.fulfill({ json: MAP_CONFIG });
    if (path === `/trails/${SLUG}`) return route.fulfill({ json: DETAIL });
    if (path === '/me/saved-trails/ids') return route.fulfill({ json: { ids: [] } });
    if (path === '/collections') {
      if (request.method() === 'POST') {
        const body = request.postDataJSON() as { name: string; visibility: Stored['visibility'] };
        const created: Stored = { id: `c${stored.size + 1}`, ...body, items: [] };
        stored.set(created.id, created);
        return route.fulfill({ status: 201, json: summary(created) });
      }
      const contains = url.searchParams.get('contains_id');
      return route.fulfill({
        json: { items: [...stored.values()].map((c) => summary(c, contains)), next_cursor: null },
      });
    }
    const match = /^\/collections\/([^/]+)(\/items)?$/.exec(path);
    const found = match ? stored.get(match[1] ?? '') : undefined;
    if (match && found) {
      if (match[2] && request.method() === 'PUT') {
        found.items = (request.postDataJSON() as { items: Stored['items'] }).items;
        return route.fulfill({ json: summary(found) });
      }
      return route.fulfill({ json: detail(found) });
    }
    return route.fulfill({
      status: 404,
      json: { error: { code: 'not_found', message: 'Not found.', details: {} } },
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
}

test('adaug traseul într-o colecție nouă și îl găsesc în pagina colecției', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/trails/${SLUG}`);
  await page.getByRole('button', { name: 'Adaugă în colecție' }).click();

  const dialog = page.getByRole('dialog', { name: 'Adaugă în colecție' });
  await dialog.getByRole('button', { name: 'Colecție nouă' }).click();
  await dialog.getByLabel('Nume').fill('Weekenduri');
  await dialog.getByRole('button', { name: 'Creează' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Weekenduri' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Închide' }).click();

  await page.goto('/collections/c1');
  await expect(page.getByRole('heading', { name: 'Weekenduri' })).toBeVisible();
  await expect(page.getByRole('article', { name: NAME })).toBeVisible();
});

test('reordonez elementele colecției doar cu tastatura', async ({ page }) => {
  await mockApi(page, [
    {
      id: 'c1',
      name: 'Weekenduri',
      visibility: 'private',
      items: [
        { type: 'trail', id: SUMMARY.id },
        { type: 'trail', id: OTHER.id },
      ],
    },
  ]);
  await page.goto('/collections/c1');
  const items = page.getByRole('list', { name: 'Elementele colecției' }).getByRole('article');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toHaveAccessibleName(NAME);

  await page.getByRole('button', { name: `Mută mai jos: ${NAME}` }).focus();
  await page.keyboard.press('Enter');

  await expect(items.first()).toHaveAccessibleName(OTHER.name);
  await expect(items.last()).toHaveAccessibleName(NAME);
});

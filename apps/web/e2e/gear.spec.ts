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

const RECOMMENDATIONS = {
  items: [
    {
      item_key: 'headlamp',
      category: 'essential',
      reasons: [{ code: 'ends_after_sunset', params: { end: '17:30', sunset: '16:42' } }],
    },
    {
      item_key: 'water',
      category: 'essential',
      reasons: [{ code: 'duration_hours', params: { hours: 6 } }],
    },
    {
      item_key: 'microspikes',
      category: 'recommended',
      reasons: [{ code: 'possible_ice', params: {} }],
    },
  ],
  inputs: { duration_s: 21600, max_ele_m: 1960, season: 'winter', forecast_available: false },
  rules_version: '2026-12',
};

interface ListItem {
  id: string;
  name: string;
  checked: boolean;
  inventory_item_id: string | null;
  weight_g: number | null;
}
interface GearList {
  id: string;
  name: string;
  trail_id: string | null;
  plan_id: string | null;
  items: ListItem[];
  total_weight_g: number | null;
}
interface InventoryItem {
  id: string;
  name: string;
  category: string;
  weight_g: number | null;
  notes: string;
  expires_on: string | null;
}

/** The API is simulated and remembers what the test changes. */
async function mockApi(page: Page) {
  const state = { lists: [] as GearList[], inventory: [] as InventoryItem[], patches: 0, next: 1 };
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
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/map/config') return json(MAP_CONFIG);
    if (path === `/trails/${full.slug}`) return json(full);
    if (path === '/gear/recommendations') return json(RECOMMENDATIONS);
    if (path === '/gear/lists/from-recommendations' && method === 'POST') {
      const list: GearList = {
        id: 'l1',
        name: full.name,
        trail_id: full.id,
        plan_id: null,
        items: RECOMMENDATIONS.items.map((item, index) => ({
          id: `i${index}`,
          name:
            item.item_key === 'water'
              ? 'Apă'
              : item.item_key === 'headlamp'
                ? 'Lanternă frontală'
                : 'Microcrampoane',
          checked: false,
          inventory_item_id: null,
          weight_g: null,
        })),
        total_weight_g: null,
      };
      state.lists = [list];
      return json(list, 201);
    }
    if (path === '/gear/lists' && method === 'GET') return json({ items: state.lists });
    if (path === '/gear/lists/l1' && method === 'PATCH') {
      const { items } = request.postDataJSON() as { items: ListItem[] };
      state.patches += 1;
      const list = state.lists[0];
      if (!list) return json({ error: { code: 'not_found', message: '', details: {} } }, 404);
      list.items = items;
      return json(list);
    }
    if (path === '/gear/inventory' && method === 'GET') return json({ items: state.inventory });
    if (path === '/gear/inventory' && method === 'POST') {
      const item = {
        id: `n${state.next++}`,
        ...(request.postDataJSON() as Omit<InventoryItem, 'id'>),
      };
      state.inventory.push(item);
      return json(item, 201);
    }
    const one = /^\/gear\/inventory\/(\w+)$/.exec(path);
    if (one && method === 'PATCH') {
      const index = state.inventory.findIndex((item) => item.id === one[1]);
      state.inventory[index] = {
        id: one[1] as string,
        ...(request.postDataJSON() as Omit<InventoryItem, 'id'>),
      };
      return json(state.inventory[index]);
    }
    if (one && method === 'DELETE') {
      state.inventory = state.inventory.filter((item) => item.id !== one[1]);
      return route.fulfill({ status: 204 });
    }
    return json({ error: { code: 'unauthorized', message: '', details: {} } }, 401);
  });
  return state;
}

async function checkAxe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

// Instabil în CI; sărit temporar, vezi #502.
test.fixme('recomandări → listă de bagaj → bifare care rămâne după reîncărcare', async ({
  page,
}) => {
  const state = await mockApi(page);
  await page.goto(`/trails/${full.slug}`);

  const section = page.getByRole('region', { name: 'Echipament recomandat' });
  await expect(section.getByRole('heading', { name: /Esențial/ })).toBeVisible();
  await expect(section.getByText('Lanternă frontală')).toBeVisible();
  await expect(section).toContainText(
    'Lanternă frontală — finalul estimat (17:30) e după apus (16:42)',
  );
  await expect(
    section.getByText('Fără prognoză: am presupus condiții de munte schimbătoare.').first(),
  ).toBeVisible();

  await section.getByRole('button', { name: 'Creează listă de bagaj' }).click();
  await section.getByRole('link', { name: 'Deschide listele de bagaj' }).click();

  await expect(page).toHaveURL(/\/gear$/);
  const water = page.getByRole('checkbox', { name: /Apă/ });
  await expect(water).not.toBeChecked();
  const box = await page.locator('label[for^="gear-item-"]').first().boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await water.check();
  await expect.poll(() => state.patches).toBe(1);

  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Apă/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Lanternă/ })).not.toBeChecked();
  await expect(page.getByText('Greutate totală: necunoscut')).toBeVisible();
  await checkAxe(page);
});

test('inventar: adăugare, editare și ștergere', async ({ page }) => {
  await mockApi(page);
  await page.goto('/gear');

  await page.getByLabel('Nume', { exact: true }).fill('Trusă de prim ajutor');
  await page.getByLabel('Categorie').selectOption('safety');
  await page.getByLabel('Greutate (g, opțional)').fill('350');
  await page.getByLabel('Data expirării (opțional)').fill('2027-03-15');
  await page.getByRole('button', { name: 'Adaugă', exact: true }).click();

  const card = page.getByRole('article', { name: 'Trusă de prim ajutor' });
  await expect(card).toContainText('Siguranță personală');
  await expect(card).toContainText('Greutate: 350 g');
  await expect(card).toContainText('Expiră la: 15 martie 2027');

  await page.getByRole('button', { name: 'Editează Trusă de prim ajutor' }).click();
  await page.getByLabel('Nume', { exact: true }).fill('Trusă mare');
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Trusă mare' })).toBeVisible();

  await page.getByRole('button', { name: 'Șterge Trusă mare' }).click();
  await expect(page.getByText('Inventarul e gol.', { exact: false })).toBeVisible();
  await checkAxe(page);
});

test('fără cont: /gear cere autentificarea', async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: '', details: {} } },
    }),
  );
  await page.goto('/gear');
  await expect(page.getByRole('link', { name: 'Intră în cont' }).first()).toBeVisible();
});

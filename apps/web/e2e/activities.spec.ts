import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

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

const OLD_ID = '11111111-1111-4111-8111-111111111111';
const NEW_ID = '66666666-6666-4666-8666-666666666666';

function summary(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name,
    type: 'hiking',
    started_at: '2026-07-10T06:00:00Z',
    distance_m: 8000,
    moving_time_s: 3 * 3600,
    elapsed_time_s: 4 * 3600,
    ascent_m: 700,
    descent_m: 650,
    max_ele_m: 2100,
    visibility: 'private',
    source: 'recorded',
    ...overrides,
  };
}

const IMPORTED = {
  ...summary(NEW_ID, 'Bușteni – Babele', {
    source: 'gpx',
    started_at: '2026-08-02T05:30:00Z',
    distance_m: 2400,
    moving_time_s: 5400,
    elapsed_time_s: 6300,
    ascent_m: 410,
  }),
  geometry: {
    type: 'LineString',
    coordinates: [
      [25.5, 45.4, 900],
      [25.51, 45.41, 1100],
      [25.52, 45.43, 1300],
    ],
  },
  profile: { distances_m: [0, 1200, 2400], elevations_m: [900, 1100, 1300] },
  splits: [
    { km: 1, duration_s: 1500, ascent_m: 180 },
    { km: 2, duration_s: 2700, ascent_m: 230 },
  ],
  trail: null,
  elevation_source: 'dem',
  notes: null,
};

/** Simulated API for a signed-in user with one activity, who imports a second one. */
async function mockApi(page: Page) {
  const state = {
    items: [summary(OLD_ID, 'Plimbare prin Postăvarul')] as Record<string, unknown>[],
    imported: null as Record<string, unknown> | null,
    deleted: false,
  };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/map/config') return json(MAP_CONFIG);
    if (path === '/activities' && request.method() === 'GET') {
      return json({ items: state.items, next_cursor: null });
    }
    if (path === '/activities/import' && request.method() === 'POST') {
      state.imported = { ...IMPORTED };
      state.items = [summary(NEW_ID, 'Bușteni – Babele', { source: 'gpx' }), ...state.items];
      return json(state.imported, 201);
    }
    if (path === `/activities/${NEW_ID}`) {
      if (request.method() === 'DELETE') {
        state.deleted = true;
        state.imported = null;
        state.items = state.items.filter((item) => item.id !== NEW_ID);
        return route.fulfill({ status: 204 });
      }
      if (request.method() === 'PATCH') {
        state.imported = { ...state.imported, ...(request.postDataJSON() as object) };
        return json(state.imported);
      }
      return state.imported
        ? json(state.imported)
        : json({ error: { code: 'not_found', message: '', details: {} } }, 404);
    }
    return json({ error: { code: 'unauthorized', message: '', details: {} } }, 401);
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
  return state;
}

test('import → detalii → ștergere', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/activities');

  await expect(page.getByRole('heading', { level: 1, name: 'Activitățile mele' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Plimbare prin Postăvarul' })).toBeVisible();

  await page.getByLabel('Fișier GPX, FIT sau TCX').setInputFiles({
    name: 'busteni-babele.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx version="1.1"><trk/></gpx>'),
  });

  await expect(page).toHaveURL(new RegExp(`/activities/${NEW_ID}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Bușteni – Babele' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Harta activității' })).toBeVisible();
  await expect(page.getByTestId('activity-stats')).toContainText('2,4');
  await expect(page.getByRole('region', { name: 'Profil de altitudine' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Împărțiri pe kilometru' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Privat' })).toBeChecked();

  await page.getByRole('button', { name: 'Șterge activitatea' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Nu se poate anula.');
  await dialog.getByRole('button', { name: 'Șterge definitiv' }).click();

  await expect(page).toHaveURL(/\/activities$/);
  expect(state.deleted).toBe(true);
  await expect(page.getByRole('link', { name: 'Plimbare prin Postăvarul' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bușteni – Babele' })).toHaveCount(0);
});

test('vizitatorul anonim e trimis la autentificare', async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: '', details: {} } },
    }),
  );
  await page.goto('/activities');
  await expect(page).toHaveURL(/\/login\?next=%2Factivities|\/login\?next=\/activities/);
});

test('accesibilitate (axe) pentru listă și detalii', async ({ page }) => {
  const state = await mockApi(page);
  state.imported = { ...IMPORTED };
  for (const path of ['/activities', `/activities/${NEW_ID}`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/Se încarcă/)).toHaveCount(0);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, path).toEqual([]);
  }
});

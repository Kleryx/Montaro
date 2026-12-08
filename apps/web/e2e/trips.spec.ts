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

const PLAN = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Bușteni – Babele',
  description: null,
  profile: 'hiking',
  stats: {
    length_m: 12000,
    ascent_m: 900,
    descent_m: 300,
    duration_s: 18000,
    min_ele_m: null,
    max_ele_m: null,
  },
  visibility: 'private',
  share_url: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
};

const TRAIL = {
  id: '33333333-3333-4333-8333-333333333333',
  slug: 'babele-omu',
  name: 'Babele – Omu',
  activity: 'hiking',
  length_m: 5000,
  ascent_m: 600,
  duration_s: null,
  effort: null,
  start: null,
  areas: [],
};

const TRIP_ID = '44444444-4444-4444-8444-444444444444';
const HUT_ID = '55555555-5555-4555-8555-555555555555';

/** Simulated API for a signed-in user with one plan and one saved trail. */
async function mockApi(page: Page) {
  const state = { trip: null as Record<string, unknown> | null, posted: null as unknown };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/map/config') return json(MAP_CONFIG);
    if (path === '/me/saved-trails/ids') return json({ ids: [TRAIL.id] });
    if (path === '/me/saved-trails') {
      return json({
        items: [{ trail: TRAIL, saved_at: '2026-12-01T10:00:00Z' }],
        next_cursor: null,
      });
    }
    if (path === '/plans') return json({ items: [PLAN], next_cursor: null });
    if (path === `/plans/${PLAN.id}`) {
      return json({
        ...PLAN,
        waypoints: [],
        geometry: {
          type: 'LineString',
          coordinates: [
            [25.5, 45.4],
            [25.46, 45.4],
          ],
        },
      });
    }
    if (path === `/trails/${TRAIL.slug}`) {
      return json({
        ...TRAIL,
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [25.465, 45.4],
              [25.45, 45.44],
            ],
          ],
        },
      });
    }
    if (path === '/pois/nearby') {
      return json({
        items: [
          {
            id: HUT_ID,
            category: 'alpine_hut',
            name: 'Cabana Babele',
            ele_m: 2200,
            geometry: { type: 'Point', coordinates: [25.46, 45.4] },
            distance_m: 150,
            bearing_deg: 0,
          },
        ],
      });
    }
    if (path === '/trips' && request.method() === 'GET') {
      return json({ items: state.trip ? [state.trip] : [], next_cursor: null });
    }
    if (path === '/trips' && request.method() === 'POST') {
      state.posted = request.postDataJSON();
      state.trip = {
        id: TRIP_ID,
        name: 'Bucegi în două zile',
        start_date: null,
        days: [
          {
            day_number: 1,
            plan: PLAN,
            trail: null,
            overnight_poi: { id: HUT_ID, name: 'Cabana Babele', category: 'alpine_hut' },
            stats: { length_m: 12000, ascent_m: 900, descent_m: 300, duration_s: 18000 },
            notes: null,
          },
          {
            day_number: 2,
            plan: null,
            trail: TRAIL,
            overnight_poi: null,
            stats: { length_m: 5000, ascent_m: 600, descent_m: null, duration_s: null },
            notes: null,
          },
        ],
        totals: { length_m: 17000, ascent_m: 1500, descent_m: null, duration_s: null },
        warnings: [{ code: 'day_not_connected', day_number: 2, gap_m: 393 }],
      };
      return json(state.trip, 201);
    }
    if (path === `/trips/${TRIP_ID}` && request.method() === 'GET') {
      return state.trip ? json(state.trip) : json({ error: { code: 'not_found' } }, 404);
    }
    if (path === `/trips/${TRIP_ID}/gpx`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/gpx+xml',
        body: '<?xml version="1.0"?><gpx version="1.1"><trk/><trk/></gpx>',
      });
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

test('tură nouă din Salvate → zile, popas → totaluri, avertisment și GPX', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/saved');
  await page.getByRole('tab', { name: 'Ture' }).click();
  await expect(page.getByText('Nu ai încă nicio tură de mai multe zile.')).toBeVisible();
  await page.getByRole('link', { name: 'Tură nouă' }).click();

  await expect(page).toHaveURL(/\/trips\/new$/);
  await page.getByLabel('Numele turei').fill('Bucegi în două zile');

  await page.getByRole('button', { name: 'Adaugă o zi' }).click();
  await page.getByLabel('Caută în planuri și trasee salvate').fill('babele');
  await page.getByRole('button', { name: 'Plan: Bușteni – Babele' }).click();
  await page.getByRole('button', { name: 'Adaugă o zi' }).click();
  await page.getByRole('button', { name: 'Traseu: Babele – Omu' }).click();

  const day1 = page.getByRole('article', { name: 'Ziua 1' });
  await day1.getByRole('button', { name: 'Alege popasul' }).click();
  await day1.getByRole('button', { name: /Cabana Babele · Cabană/ }).click();
  await expect(day1.getByText('Popas: Cabana Babele · Cabană')).toBeVisible();
  await expect(
    day1.getByText('Verifică direct cu cabana dacă e deschisă și are locuri.'),
  ).toBeVisible();
  await expect(page.getByText('Ziua 2: linie întreruptă')).toBeVisible();

  await page.getByRole('button', { name: 'Salvează tura' }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${TRIP_ID}$`));
  expect(state.posted).toEqual({
    name: 'Bucegi în două zile',
    start_date: null,
    days: [
      { day_number: 1, plan_id: PLAN.id, trail_id: null, overnight_poi_id: HUT_ID, notes: null },
      { day_number: 2, plan_id: null, trail_id: TRAIL.id, overnight_poi_id: null, notes: null },
    ],
  });

  const totals = page.getByRole('region', { name: 'Totaluri' });
  await expect(totals.getByText('17,0 km')).toBeVisible();
  await expect(totals.getByText('necunoscut').first()).toBeVisible();
  await expect(page.getByText('Ziua 2 începe la 393 m de finalul zilei 1.')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descarcă GPX' }).click();
  expect((await download).suggestedFilename()).toBe('Bucegi-în-două-zile.gpx');

  await page.goto('/saved');
  await page.getByRole('tab', { name: 'Ture' }).click();
  const card = page.getByRole('article', { name: 'Bucegi în două zile' });
  await expect(card.getByText('2 zile')).toBeVisible();
  await card.getByRole('link', { name: 'Deschide tura Bucegi în două zile' }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${TRIP_ID}$`));
  await expect(page.getByLabel('Numele turei')).toHaveValue('Bucegi în două zile');
});

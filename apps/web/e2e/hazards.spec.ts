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

const DAY = 24 * 60 * 60 * 1000;

function hazard(id: string, overrides: Record<string, unknown> = {}) {
  const observed = Date.now() - 2 * DAY;
  return {
    id,
    type: 'bear',
    geometry: { type: 'Point', coordinates: [25.46, 45.41] },
    observed_at: new Date(observed).toISOString(),
    expires_at: new Date(observed + 7 * DAY).toISOString(),
    text: 'Urs văzut lângă pârâu.',
    author: { id: 'u-1', display_name: 'Ana' },
    confirmations: 1,
    status: 'visible',
    ...overrides,
  };
}

/** The API is simulated: the trail, the map configuration and the hazard reports. */
async function mockApi(page: Page, options: { createStatus?: number } = {}) {
  const created: Record<string, unknown>[] = [];
  const reports = [hazard('h-1')];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes('/api/v1/map/config')) return route.fulfill({ json: MAP_CONFIG });
    if (url.includes('/api/v1/hazards')) {
      if (request.method() === 'POST' && url.endsWith('/hazards')) {
        const body = request.postDataJSON() as Record<string, unknown>;
        if (options.createStatus && options.createStatus !== 201) {
          return route.fulfill({
            status: options.createStatus,
            json: {
              error: { code: 'email_not_verified', message: 'Verify your email.', details: {} },
            },
          });
        }
        created.push(body);
        const saved = hazard('h-new', { ...body, text: body['text'], confirmations: 0 });
        reports.unshift(saved);
        return route.fulfill({ status: 201, json: saved });
      }
      if (request.method() === 'POST') {
        reports[0] = hazard('h-1', { confirmations: 2 });
        return route.fulfill({ json: reports[0] });
      }
      return route.fulfill({ json: { items: reports } });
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
  return created;
}

test.describe('rapoarte de pericol', () => {
  test('arată rapoartele neverificate, confirmă și trimite un raport nou', async ({ page }) => {
    const created = await mockApi(page);
    await page.goto(`/trails/${full.slug}`);

    const section = page.getByRole('region', { name: 'Pericole raportate de comunitate' });
    await expect(section).toBeVisible();
    await expect(section.getByRole('article')).toHaveCount(1);
    await expect(section.getByText('Raport comunitar, neverificat').first()).toBeVisible();
    await expect(section.getByText(/observat acum 2 zile/)).toBeVisible();
    await expect(section.getByText('1 confirmare')).toBeVisible();

    await section.getByRole('button', { name: 'Confirm și eu' }).click();
    await expect(section.getByText('2 confirmări')).toBeVisible();

    await section.getByRole('button', { name: 'Raportează un pericol' }).click();
    const form = page.getByRole('form', { name: 'Raportează un pericol' });
    await form.getByRole('radio', { name: /Câini de stână/ }).check();
    await form.getByLabel('Latitudine').fill('45.41');
    await form.getByLabel('Longitudine').fill('25.46');
    await form.getByLabel('Ce ai observat').fill('Doi câini lângă stână, fără cioban.');
    await form.getByRole('button', { name: 'Trimite raportul' }).click();

    await expect(section.getByRole('article')).toHaveCount(2);
    await expect(section.getByText('Doi câini lângă stână, fără cioban.')).toBeVisible();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      type: 'sheepdog',
      geometry: { type: 'Point', coordinates: [25.46, 45.41] },
      text: 'Doi câini lângă stână, fără cioban.',
      photo_ids: [],
    });
  });

  test('arată eroarea când e-mailul nu e verificat', async ({ page }) => {
    const created = await mockApi(page, { createStatus: 403 });
    await page.goto(`/trails/${full.slug}`);
    const section = page.getByRole('region', { name: 'Pericole raportate de comunitate' });
    await section.getByRole('button', { name: 'Raportează un pericol' }).click();
    const form = page.getByRole('form', { name: 'Raportează un pericol' });
    await form.getByRole('radio', { name: /Urs/ }).check();
    await form.getByLabel('Latitudine').fill('45.41');
    await form.getByLabel('Longitudine').fill('25.46');
    await form.getByLabel('Ce ai observat').fill('Urs.');
    await form.getByRole('button', { name: 'Trimite raportul' }).click();
    await expect(form.getByRole('alert')).toContainText('Verifică mai întâi adresa de e-mail');
    await expect(form.getByText(/Raportul a fost trimis/)).toHaveCount(0);
    expect(created).toHaveLength(0);
  });

  test('secțiunea nu are probleme de accesibilitate', async ({ page }) => {
    await mockApi(page);
    await page.goto(`/trails/${full.slug}`);
    await expect(
      page.getByRole('region', { name: 'Pericole raportate de comunitate' }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('section[aria-labelledby="trail-hazards-title"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});

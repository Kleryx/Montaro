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

function today(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function hour(date: string, h: number, temperature: number | null = -2.5 + (h - 6) * 0.5) {
  return {
    time: `${date}T${String(h).padStart(2, '0')}:00`,
    temperature_c: temperature,
    apparent_temperature_c: -7,
    precipitation_mm: h === 9 ? 1.2 : 0,
    precipitation_probability_pct: 10,
    wind_speed_kmh: 25,
    wind_gusts_kmh: 48,
    weather_code: h === 12 ? 73 : 3,
    cape_jkg: 0,
    snow_depth_cm: 35,
    is_day: true,
  };
}

function weather(date: string, extra: Record<string, unknown> = {}) {
  const daily = {
    temperature_min_c: -6.5,
    temperature_max_c: 1.5,
    precipitation_sum_mm: 2.4,
    wind_gusts_max_kmh: 62,
    sunrise: `${date}T07:30`,
    sunset: `${date}T16:50`,
  };
  return {
    date,
    provider: {
      id: 'open_meteo',
      name: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      url: 'https://open-meteo.com',
    },
    generated_at: '2026-12-08T06:00:00Z',
    fetched_at: '2026-12-08T06:40:00Z',
    stale: false,
    points: [
      {
        kind: 'start',
        name: 'Poiana Izvoarelor',
        lon: 25.45,
        lat: 45.4,
        ele_m: 820,
        hourly: Array.from({ length: 24 }, (_, h) => hour(date, h)),
        daily,
        freezing_level_m: 1800,
      },
      {
        kind: 'highest',
        name: null,
        lon: 25.47,
        lat: 45.42,
        ele_m: 1960,
        hourly: Array.from({ length: 24 }, (_, h) => hour(date, h, h === 10 ? null : -9)),
        daily: { ...daily, temperature_min_c: null },
        freezing_level_m: null,
      },
    ],
    ...extra,
  };
}

/** The API is simulated: the trail, the map configuration and the forecast. */
async function mockApi(
  page: Page,
  respondWeather: (date: string) => { status: number; json: unknown },
) {
  const requested: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/map/config')) return route.fulfill({ json: MAP_CONFIG });
    // The 7-day overview has its own unit tests; a 404 keeps it out of these scenarios.
    if (url.pathname.endsWith('/weather/week')) return route.fulfill({ status: 404, json: {} });
    if (url.pathname.endsWith('/weather')) {
      const date = url.searchParams.get('date') ?? '';
      requested.push(date);
      return route.fulfill(respondWeather(date));
    }
    if (url.pathname.startsWith('/api/v1/trails/')) return route.fulfill({ json: full });
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    });
  });
  await page.route(`${TILES}/**`, (route) => {
    if (new URL(route.request().url()).pathname.endsWith('.json')) {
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

function section(page: Page) {
  return page.getByRole('region', { name: 'Vremea pe traseu' });
}

test('schimbarea zilei face o cerere nouă, iar graficul și cardurile corespund fixture-ului', async ({
  page,
}) => {
  const requested = await mockApi(page, (date) => ({ status: 200, json: weather(date) }));
  await page.goto(`/trails/${full.slug}`);
  const weatherSection = section(page);
  await expect(weatherSection).toBeVisible();

  const cards = weatherSection.getByRole('list', { name: 'Prognoza pe puncte ale traseului' });
  await expect(cards.getByRole('listitem')).toHaveCount(2);
  await expect(cards).toContainText('Start: Poiana Izvoarelor');
  await expect(cards).toContainText('Ninsoare moderată');
  await expect(cards).toContainText('-6,5 °C');
  // The second point has no minimum temperature: shown as "necunoscut", never 0.
  await expect(cards.getByRole('listitem').nth(1)).toContainText('necunoscut');

  await expect(weatherSection.getByRole('img', { name: /Prognoză orară/ })).toBeVisible();
  await expect(weatherSection.getByRole('table').getByRole('row')).toHaveCount(17);
  await expect(weatherSection).toContainText('Sursa: Open-Meteo. Prognoză generată:');
  await expect(weatherSection).toContainText('Preluată:');
  await expect(weatherSection).toContainText(
    'Prognozele pentru munte au incertitudine mare. Verifică din nou înainte de plecare.',
  );

  // The other point has a missing hour: the row says "necunoscut".
  await weatherSection.getByRole('button', { name: 'Punctul cel mai înalt' }).click();
  await expect(weatherSection.getByRole('table')).toContainText('necunoscut');

  expect(requested).toEqual([today()]);
  const days = weatherSection.getByRole('group', { name: 'Ziua prognozei' }).getByRole('button');
  await expect(days).toHaveCount(7);
  await days.nth(2).click();
  await expect(days.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => requested.length).toBe(2);
  expect(requested[1]).not.toBe(requested[0]);
  expect(requested[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(weatherSection.getByRole('table')).toContainText(/\d{2}:00/);

  const results = await new AxeBuilder({ page })
    .include('section[aria-labelledby="trail-weather-title"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('prognoza veche (stale) arată avertizarea', async ({ page }) => {
  await mockApi(page, (date) => ({ status: 200, json: weather(date, { stale: true }) }));
  await page.goto(`/trails/${full.slug}`);
  await expect(section(page)).toContainText(
    'Prognoza poate fi depășită: furnizorul nu a răspuns, afișăm ultima variantă salvată.',
  );
});

test('eroarea provider_unavailable are mesaj și „Reîncearcă”', async ({ page }) => {
  let fail = true;
  await mockApi(page, (date) =>
    fail
      ? {
          status: 502,
          json: { error: { code: 'provider_unavailable', message: 'x', details: {} } },
        }
      : { status: 200, json: weather(date) },
  );
  await page.goto(`/trails/${full.slug}`);
  await expect(section(page).getByRole('alert')).toContainText(
    'Prognoza nu a putut fi încărcată: furnizorul nu răspunde.',
  );
  fail = false;
  await section(page).getByRole('button', { name: 'Reîncearcă' }).click();
  await expect(section(page).getByRole('list', { name: /Prognoza pe puncte/ })).toBeVisible();
});

test('limita zilnică și furnizorul neconfigurat au mesajele lor', async ({ page }) => {
  await mockApi(page, () => ({
    status: 503,
    json: {
      error: { code: 'provider_quota_exceeded', message: 'x', details: { retry_after_s: 600 } },
    },
  }));
  await page.goto(`/trails/${full.slug}`);
  await expect(section(page).getByRole('alert')).toContainText(
    /Am atins limita zilnică de prognoze\. Încearcă după \d{2}:\d{2}\./,
  );
});

test('furnizor neconfigurat: mesaj clar, fără prognoză inventată', async ({ page }) => {
  await mockApi(page, () => ({
    status: 503,
    json: { error: { code: 'provider_not_configured', message: 'x', details: {} } },
  }));
  await page.goto(`/trails/${full.slug}`);
  await expect(section(page).getByRole('alert')).toHaveText('Prognoza nu e disponibilă acum.');
  await expect(section(page).getByRole('table')).toHaveCount(0);
});

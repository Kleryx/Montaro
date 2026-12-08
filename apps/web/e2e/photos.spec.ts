import AxeBuilder from '@axe-core/playwright';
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

const S3 = 'https://s3.montaro.test';
const ME = { id: 'u-me', display_name: 'Ana', locale: 'ro' };

// 1x1 transparent PNG (no EXIF, so no GPS).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==',
  'base64',
);

interface Recorded {
  uploads: Record<string, unknown>[];
  completes: Record<string, unknown>[];
  puts: number;
}

/** Simulated API and S3: uploads become `pending_review` photos of the signed-in user. */
async function mockApi(
  page: Page,
  options: { failUpload?: { status: number; code: string } } = {},
) {
  const recorded: Recorded = { uploads: [], completes: [], puts: 0 };
  const photos: unknown[] = [
    {
      id: 'ph-1',
      status: 'visible',
      urls: {
        thumb_400: `${S3}/img/1-400.png`,
        medium_1024: `${S3}/img/1-1024.png`,
        large_2048: `${S3}/img/1-2048.png`,
      },
      caption: 'Creasta văzută de jos',
      alt_text: 'Creastă stâncoasă sub cer senin',
      author: { id: 'u-other', display_name: 'Radu' },
      location: null,
      taken_at: '2026-08-15T09:30:00Z',
      created_at: '2026-08-16T10:00:00Z',
    },
  ];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/map/config') return route.fulfill({ json: MAP_CONFIG });
    if (path === `/trails/${SLUG}`) return route.fulfill({ json: DETAIL });
    if (path === '/auth/me') return route.fulfill({ json: ME });
    if (path === '/photos' && request.method() === 'GET') {
      return route.fulfill({ json: { items: photos, next_cursor: null } });
    }
    if (path === '/photos/uploads' && request.method() === 'POST') {
      if (options.failUpload) {
        const { status, code } = options.failUpload;
        return route.fulfill({
          status,
          json: { error: { code, message: code, details: {} } },
        });
      }
      recorded.uploads.push(request.postDataJSON() as Record<string, unknown>);
      return route.fulfill({
        status: 201,
        json: {
          upload_id: 'up-1',
          upload_url: `${S3}/bucket/up-1`,
          expires_at: '2026-12-08T12:00:00Z',
        },
      });
    }
    if (path === '/photos/uploads/up-1/complete') {
      recorded.completes.push(request.postDataJSON() as Record<string, unknown>);
      photos.push({
        id: 'ph-2',
        status: 'pending_review',
        urls: null,
        caption: 'Poza mea',
        alt_text: 'Un indicator pe potecă',
        author: ME,
        location: null,
        taken_at: null,
        created_at: '2026-12-08T11:00:00Z',
      });
      return route.fulfill({ status: 202, json: { photo_id: 'ph-2', status: 'processing' } });
    }
    return route.fulfill({
      status: 404,
      json: { error: { code: 'not_found', message: 'nope', details: {} } },
    });
  });
  await page.route(`${S3}/**`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'PUT',
          'access-control-allow-headers': '*',
        },
      });
    }
    if (request.method() === 'PUT') {
      recorded.puts += 1;
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' } });
    }
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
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
  return recorded;
}

const file = { name: 'indicator.png', mimeType: 'image/png', buffer: PNG };

test('încărcare fără locație: PUT pe URL-ul presemnat, complete fără location, apare „În verificare”', async ({
  page,
}) => {
  const recorded = await mockApi(page);
  await page.goto(`/trails/${SLUG}`);
  await expect(page.getByRole('img', { name: 'Creastă stâncoasă sub cer senin' })).toBeVisible();

  await page.getByRole('button', { name: 'Adaugă fotografii' }).click();
  await page.getByLabel('Alege fotografii').setInputFiles(file);
  await page.getByLabel('Legendă').fill('Poza mea');
  await page.getByLabel('Text alternativ').fill('Un indicator pe potecă');
  await expect(
    page.getByRole('checkbox', { name: 'Atașează locația fotografiei' }),
  ).not.toBeChecked();
  await page.getByRole('button', { name: 'Încarcă', exact: true }).click();

  await expect(page.getByText('Fotografiile au fost trimise.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Încărcare indicator.png' })).toHaveAttribute(
    'value',
    '100',
  );
  expect(recorded.puts).toBe(1);
  expect(recorded.uploads[0]).toMatchObject({
    content_type: 'image/png',
    target: { type: 'trail', id: TRAIL_ID },
  });
  expect(recorded.completes).toHaveLength(1);
  expect(recorded.completes[0]).not.toHaveProperty('location');
  expect(recorded.completes[0]).toMatchObject({
    caption: 'Poza mea',
    alt_text: 'Un indicator pe potecă',
  });
  // The gallery is read again and shows the new photo, with its state, to its author.
  await expect(page.getByText('În verificare')).toBeVisible();
});

test('galeria și vizualizatorul merg cu tastatura și nu au încălcări axe', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/trails/${SLUG}`);
  const open = page.getByRole('button', {
    name: 'Deschide fotografia: Creastă stâncoasă sub cer senin',
  });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Fotografia 1 din 1' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Creasta văzută de jos')).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

for (const [status, code, text] of [
  [413, 'file_too_large', 'Fotografia are peste 20 MB.'],
  [415, 'unsupported_media_type', 'Tipul fișierului nu e acceptat'],
  [429, 'rate_limited', 'limita de 30 de fotografii pe zi'],
] as const) {
  test(`eroarea ${status} ${code} a API-ului e afișată`, async ({ page }) => {
    const recorded = await mockApi(page, { failUpload: { status, code } });
    await page.goto(`/trails/${SLUG}`);
    await page.getByRole('button', { name: 'Adaugă fotografii' }).click();
    await page.getByLabel('Alege fotografii').setInputFiles(file);
    await page.getByRole('button', { name: 'Încarcă', exact: true }).click();
    await expect(page.locator('form').getByRole('alert')).toContainText(text);
    expect(recorded.puts).toBe(0);
  });
}

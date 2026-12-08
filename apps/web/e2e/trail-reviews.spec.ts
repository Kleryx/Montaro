import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const SLUG = 'poiana-cabana-exemplu';
const TILES = 'https://tiles.montaro.test';

const trail = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: SLUG,
  name: 'Poiana Izvoarelor – Cabana Exemplu',
  from_name: null,
  to_name: null,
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
  bbox: null,
  areas: [],
  status: 'active',
  description: null,
  website: null,
  operator: null,
  network: null,
  min_ele_m: null,
  max_ele_m: null,
  duration_reverse_s: null,
  direction_confidence: 'unknown',
  osm_direction_reversed: false,
  gaps: { count: 0, length_m: 0 },
  geometry: null,
  pois: [],
  stages: [],
  parent: null,
  source: {
    type: 'osm',
    osm_type: 'relation',
    osm_id: 1,
    osm_url: 'https://www.openstreetmap.org/relation/1',
    osm_timestamp: '2026-11-30T10:00:00Z',
    imported_at: '2026-12-07T03:10:00Z',
  },
  attribution: ['© OpenStreetMap contributors (ODbL)'],
  tags: {},
};

interface Review {
  id: string;
  author: { id: string; display_name: string };
  rating: number;
  text: string;
  hiked_on: string;
  helpful_count: number;
  created_at: string;
  updated_at: string;
}

const other: Review = {
  id: 'r-1',
  author: { id: 'u-1', display_name: 'Ana' },
  rating: 4,
  text: 'Traseu frumos, marcaj clar.',
  hiked_on: '2026-10-03',
  helpful_count: 2,
  created_at: '2026-10-04T08:00:00Z',
  updated_at: '2026-10-04T08:00:00Z',
};

function summaryOf(items: Review[]) {
  const distribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  for (const item of items)
    distribution[String(item.rating)] = (distribution[String(item.rating)] ?? 0) + 1;
  const count = items.length;
  const average = count ? items.reduce((sum, item) => sum + item.rating, 0) / count : null;
  return { count, average, distribution };
}

/** The API is simulated: trail, map config, session and an in-memory list of reviews. */
async function mockApi(page: Page, options: { signedIn: boolean; putStatus?: number }) {
  const reviews: Review[] = [other];
  const puts: unknown[] = [];
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path.endsWith('/auth/me')) {
      return options.signedIn
        ? json({ id: 'me', display_name: 'Eu', locale: 'ro' })
        : json({ error: { code: 'unauthorized', message: 'x', details: {} } }, 401);
    }
    if (path.endsWith('/map/config')) {
      return json({
        data_version: '1',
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
      });
    }
    if (path.endsWith('/reviews/me')) {
      if (request.method() === 'PUT') {
        if (options.putStatus && options.putStatus !== 200) {
          const code = options.putStatus === 403 ? 'email_not_verified' : 'rate_limited';
          return json({ error: { code, message: code, details: {} } }, options.putStatus);
        }
        const body = request.postDataJSON() as Record<string, unknown>;
        puts.push(body);
        const mine = {
          ...other,
          id: 'r-mine',
          author: { id: 'me', display_name: 'Eu' },
          helpful_count: 0,
          ...body,
        } as Review;
        const index = reviews.findIndex((item) => item.id === 'r-mine');
        if (index >= 0) reviews[index] = mine;
        else reviews.push(mine);
        return json(mine);
      }
      const index = reviews.findIndex((item) => item.id === 'r-mine');
      if (index >= 0) reviews.splice(index, 1);
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/reviews')) {
      return json({ items: reviews, next_cursor: null, summary: summaryOf(reviews) });
    }
    if (path.includes('/trails/')) return json(trail);
    return json({ error: { code: 'not_found', message: 'x', details: {} } }, 404);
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
  return puts;
}

async function checkAxe(page: Page) {
  const results = await new AxeBuilder({ page })
    .include('section[aria-labelledby="trail-reviews-title"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390 px', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('anonim vede rezumatul și lista, cu invitația de a intra în cont', async ({ page }) => {
      await mockApi(page, { signedIn: false });
      await page.goto(`/trails/${SLUG}`);
      const section = page.getByRole('region', { name: 'Recenzii' });
      await expect(section.getByText('4,0 din 5 (1 recenzie)')).toBeVisible();
      await expect(section.getByText('Traseu frumos, marcaj clar.')).toBeVisible();
      await expect(
        section.getByRole('link', { name: 'Intră în cont ca să scrii o recenzie' }),
      ).toBeVisible();
      await checkAxe(page);
    });

    test('flux complet: scrie, editează și șterge recenzia proprie', async ({ page }) => {
      const puts = await mockApi(page, { signedIn: true });
      await page.goto(`/trails/${SLUG}`);
      const section = page.getByRole('region', { name: 'Recenzii' });
      await expect(section.getByRole('heading', { name: 'Scrie o recenzie' })).toBeVisible();

      // Keyboard: the rating group is a radio group.
      await section.getByRole('radio', { name: '1 din 5' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(section.getByRole('radio', { name: '2 din 5' })).toBeChecked();
      await section.getByRole('radio', { name: '5 din 5' }).check({ force: true });
      const box = await section.getByRole('radio', { name: '5 din 5' }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);

      await section.getByLabel('Data parcurgerii').fill('2026-10-03');
      await section.getByLabel(/Experiența ta/).fill('Un drum lung, dar frumos.');
      await section.getByRole('button', { name: 'Publică recenzia' }).click();
      await expect(section.getByText('Recenzia ta a fost salvată.')).toBeVisible();
      expect(puts[0]).toEqual({
        rating: 5,
        text: 'Un drum lung, dar frumos.',
        hiked_on: '2026-10-03',
      });
      await expect(section.getByText('4,5 din 5 (2 recenzii)')).toBeVisible();
      await expect(section.getByRole('heading', { name: 'Editează recenzia ta' })).toBeVisible();
      await checkAxe(page);

      await section.getByRole('radio', { name: '3 din 5' }).check({ force: true });
      await section.getByRole('button', { name: 'Salvează modificările' }).click();
      await expect(section.getByText('3,5 din 5 (2 recenzii)')).toBeVisible();

      await section.getByRole('button', { name: 'Șterge recenzia' }).click();
      await section.getByRole('button', { name: 'Da, șterge' }).click();
      await expect(section.getByText('Recenzia ta a fost ștearsă.')).toBeVisible();
      await expect(section.getByText('4,0 din 5 (1 recenzie)')).toBeVisible();
    });

    test('403 și 429 arată mesaje, nu succes', async ({ page }) => {
      await mockApi(page, { signedIn: true, putStatus: 403 });
      await page.goto(`/trails/${SLUG}`);
      const section = page.getByRole('region', { name: 'Recenzii' });
      await section.getByRole('radio', { name: '4 din 5' }).check({ force: true });
      await section.getByLabel('Data parcurgerii').fill('2026-10-03');
      await section.getByRole('button', { name: 'Publică recenzia' }).click();
      await expect(section.getByText('Adresa ta de e-mail nu e verificată încă.')).toBeVisible();
      await expect(
        section.getByRole('button', { name: 'Retrimite e-mailul de verificare' }),
      ).toBeVisible();

      await page.unroute('**/api/v1/**');
      await mockApi(page, { signedIn: true, putStatus: 429 });
      await page.reload();
      await section.getByRole('radio', { name: '4 din 5' }).check({ force: true });
      await section.getByLabel('Data parcurgerii').fill('2026-10-03');
      await section.getByRole('button', { name: 'Publică recenzia' }).click();
      await expect(section.getByText(/limita de 10 recenzii pe zi/)).toBeVisible();
      await expect(section.getByText('Recenzia ta a fost salvată.')).toHaveCount(0);
    });
  });
}

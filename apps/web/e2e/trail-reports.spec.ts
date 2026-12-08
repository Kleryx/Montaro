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

/** `YYYY-MM-DD` of the day `daysAgo` days before today, in the browser's time zone. */
function isoDaysAgo(daysAgo: number): string {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

interface Report {
  id: string;
  author: { id: string; display_name: string };
  hiked_on: string;
  conditions: string[];
  text: string | null;
  photos_count: number;
  freshness: 'recent' | 'older' | 'old';
  created_at: string;
}

function seed(): Report[] {
  return [
    {
      id: 'rep-recent',
      author: { id: 'u-radu', display_name: 'Radu' },
      hiked_on: isoDaysAgo(2),
      conditions: ['snow', 'damaged_marking'],
      text: 'Zăpadă pe creastă, marcajul lipsește pe ultima porțiune.',
      photos_count: 1,
      freshness: 'recent',
      created_at: '2026-12-06T08:00:00Z',
    },
    {
      id: 'rep-older',
      author: { id: 'u-ioana', display_name: 'Ioana' },
      hiked_on: isoDaysAgo(15),
      conditions: ['mud'],
      text: 'Noroi în pădure.',
      photos_count: 0,
      freshness: 'older',
      created_at: '2026-11-23T08:00:00Z',
    },
    {
      id: 'rep-old',
      author: { id: 'u-mihai', display_name: 'Mihai' },
      hiked_on: isoDaysAgo(60),
      conditions: ['good'],
      text: 'Fără probleme la vremea aceea.',
      photos_count: 0,
      freshness: 'old',
      created_at: '2026-10-09T08:00:00Z',
    },
  ];
}

interface Recorded {
  posts: Record<string, unknown>[];
  uploads: Record<string, unknown>[];
  photoQueries: string[];
}

/** Simulated API and S3: a created report joins the list; a photo upload is accepted. */
async function mockApi(page: Page, options: { signedIn?: boolean; postStatus?: number } = {}) {
  const { signedIn = true, postStatus = 201 } = options;
  const reports = seed();
  const recorded: Recorded = { posts: [], uploads: [], photoQueries: [] };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/map/config') return json(MAP_CONFIG);
    if (path === `/trails/${SLUG}`) return json(DETAIL);
    if (path === '/auth/me') {
      return signedIn
        ? json(ME)
        : json({ error: { code: 'unauthorized', message: 'x', details: {} } }, 401);
    }
    if (path === `/trails/${SLUG}/reports` && request.method() === 'GET') {
      return json({ items: reports, next_cursor: null });
    }
    if (path === `/trails/${SLUG}/reports` && request.method() === 'POST') {
      if (postStatus !== 201) {
        const code = postStatus === 429 ? 'rate_limited' : 'email_not_verified';
        return json({ error: { code, message: code, details: {} } }, postStatus);
      }
      const body = request.postDataJSON() as Record<string, unknown>;
      recorded.posts.push(body);
      const created: Report = {
        id: 'rep-new',
        author: ME,
        hiked_on: String(body.hiked_on),
        conditions: body.conditions as string[],
        text: String(body.text || '') || null,
        photos_count: 0,
        freshness: 'recent',
        created_at: new Date().toISOString(),
      };
      reports.unshift(created);
      return json(created, 201);
    }
    if (path === '/photos' && request.method() === 'GET') {
      recorded.photoQueries.push(url.search);
      return json({
        items: [
          {
            id: 'ph-1',
            status: 'visible',
            urls: {
              thumb_400: `${S3}/img/1-400.png`,
              medium_1024: `${S3}/img/1-1024.png`,
              large_2048: `${S3}/img/1-2048.png`,
            },
            caption: null,
            alt_text: 'Zăpadă pe creastă',
            author: { id: 'u-radu', display_name: 'Radu' },
            location: null,
            taken_at: null,
            created_at: '2026-12-06T09:00:00Z',
          },
        ],
        next_cursor: null,
      });
    }
    if (path === '/photos/uploads' && request.method() === 'POST') {
      recorded.uploads.push(request.postDataJSON() as Record<string, unknown>);
      return json(
        {
          upload_id: 'up-1',
          upload_url: `${S3}/bucket/up-1`,
          expires_at: '2026-12-08T12:00:00Z',
        },
        201,
      );
    }
    if (path === '/photos/uploads/up-1/complete') {
      return json({ photo_id: 'ph-2', status: 'processing' }, 202);
    }
    return json({ error: { code: 'not_found', message: 'nope', details: {} } }, 404);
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

async function checkAxe(page: Page, selector: string) {
  const results = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

const file = { name: 'creasta.png', mimeType: 'image/png', buffer: PNG };

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390 px', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('lista arată insignele de prospețime și restrânge rapoartele vechi', async ({ page }) => {
      const recorded = await mockApi(page, { signedIn: false });
      await page.goto(`/trails/${SLUG}`);
      const section = page.getByRole('region', { name: 'Rapoarte de condiții' });
      await expect(section.getByText('Recent (până la 7 zile)')).toBeVisible();
      await expect(section.getByText('Mai vechi (8–30 de zile)')).toBeVisible();
      await expect(section.getByText('Zăpadă', { exact: true })).toBeVisible();
      await expect(section.getByText('Marcaj deteriorat')).toBeVisible();

      const old = section.locator('details');
      await expect(old).not.toHaveAttribute('open', '');
      await expect(section.getByText('Fără probleme la vremea aceea.')).toBeHidden();
      const summary = section.getByText('Rapoarte mai vechi (1)');
      // Keyboard: the summary is a disclosure button. (Fixed bars cover a click on small screens.)
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(section.getByText('Fără probleme la vremea aceea.')).toBeVisible();
      await expect(section.getByText('Vechi (peste 30 de zile)')).toBeVisible();

      // Photos are requested only when asked for.
      expect(recorded.photoQueries.filter((q) => q.includes('target_type=report'))).toHaveLength(0);
      const show = section.getByRole('button', { name: 'Arată fotografiile (1)' });
      await show.focus();
      await page.keyboard.press('Enter');
      await expect(section.getByRole('img', { name: 'Zăpadă pe creastă' })).toBeVisible();
      expect(recorded.photoQueries).toContain('?target_type=report&target_id=rep-recent');
      await checkAxe(page, 'section[aria-labelledby="trail-reports-title"]');
    });

    test('flux complet: raportează condițiile, apoi adaugă o fotografie', async ({ page }) => {
      const recorded = await mockApi(page);
      await page.goto(`/trails/${SLUG}`);
      await page.getByRole('button', { name: 'Raportează condițiile' }).click();
      const dialog = page.getByRole('dialog', { name: 'Raportează condițiile' });
      await expect(dialog).toBeVisible();

      // Validation first: nothing is sent and the errors are announced.
      await dialog.getByRole('button', { name: 'Trimite raportul' }).click();
      await expect(dialog.getByText('Alege data turei.')).toBeVisible();
      await expect(dialog.getByText('Alege cel puțin o condiție.')).toBeVisible();
      expect(recorded.posts).toHaveLength(0);

      const checkbox = dialog.getByRole('checkbox', { name: 'Gheață' });
      await checkbox.focus();
      await page.keyboard.press('Space');
      await expect(checkbox).toBeChecked();
      const box = await checkbox.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      await dialog.getByRole('checkbox', { name: 'Ape mari' }).check({ force: true });
      await dialog.getByLabel('Data turei').fill(isoDaysAgo(1));
      await dialog.getByLabel(/Detalii/).fill('Gheață pe porțiunea de sub șa.');
      await checkAxe(page, '[role="dialog"]');
      await dialog.getByRole('button', { name: 'Trimite raportul' }).click();

      await expect(dialog.getByText(/Raportul a fost trimis/)).toBeVisible();
      expect(recorded.posts).toEqual([
        {
          hiked_on: isoDaysAgo(1),
          conditions: ['ice', 'high_water'],
          text: 'Gheață pe porțiunea de sub șa.',
        },
      ]);

      await dialog.getByLabel('Alege fotografii').setInputFiles(file);
      await dialog.getByRole('button', { name: 'Încarcă', exact: true }).click();
      await expect(dialog.getByText('Fotografiile au fost trimise.')).toBeVisible();
      expect(recorded.uploads[0]).toMatchObject({
        content_type: 'image/png',
        target: { type: 'report', id: 'rep-new' },
      });

      await dialog.getByRole('button', { name: 'Gata' }).click();
      await expect(dialog).toBeHidden();
      const section = page.getByRole('region', { name: 'Rapoarte de condiții' });
      await expect(section.getByText('Gheață pe porțiunea de sub șa.')).toBeVisible();
    });

    test('429 și 403 arată mesaje, nu succes', async ({ page }) => {
      await mockApi(page, { postStatus: 429 });
      await page.goto(`/trails/${SLUG}`);
      await page.getByRole('button', { name: 'Raportează condițiile' }).click();
      const dialog = page.getByRole('dialog', { name: 'Raportează condițiile' });
      await dialog.getByRole('checkbox', { name: 'Noroi' }).check({ force: true });
      await dialog.getByLabel('Data turei').fill(isoDaysAgo(0));
      await dialog.getByRole('button', { name: 'Trimite raportul' }).click();
      await expect(dialog.getByText(/limita de 5 rapoarte pe zi/)).toBeVisible();
      await expect(dialog.getByText(/Raportul a fost trimis/)).toHaveCount(0);

      await page.unroute('**/api/v1/**');
      await mockApi(page, { postStatus: 403 });
      await page.reload();
      await page.getByRole('button', { name: 'Raportează condițiile' }).click();
      await dialog.getByRole('checkbox', { name: 'Noroi' }).check({ force: true });
      await dialog.getByLabel('Data turei').fill(isoDaysAgo(0));
      await dialog.getByRole('button', { name: 'Trimite raportul' }).click();
      await expect(dialog.getByText('Adresa ta de e-mail nu e verificată încă.')).toBeVisible();
      await expect(dialog.getByText(/Raportul a fost trimis/)).toHaveCount(0);
    });

    test('anonimul e trimis la autentificare, fără formular', async ({ page }) => {
      await mockApi(page, { signedIn: false });
      await page.goto(`/trails/${SLUG}`);
      await page.getByRole('button', { name: 'Raportează condițiile' }).click();
      await expect(page).toHaveURL(/\/login\?next=/);
    });
  });
}

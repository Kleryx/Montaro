import { expect, type Page, test } from '@playwright/test';

function trail(slug: string, name: string, length: number) {
  return {
    id: `id-${slug}`,
    slug,
    name,
    from_name: null,
    to_name: null,
    ref: null,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: length,
    ascent_m: 640,
    descent_m: 640,
    duration_s: 16_200,
    effort: 2,
    sac_scale_max: 'T2',
    is_loop: false,
    start: { type: 'Point', coordinates: [25.45, 45.4] },
    bbox: [25.4, 45.4, 25.5, 45.5],
    areas: [{ id: 'a1', kind: 'massif', name: 'Munții Exemplu' }],
    status: 'active',
  };
}

const SUMMARIES = [
  trail('traseu-a', 'Traseu A', 9800),
  trail('traseu-b', 'Traseu B', 5200),
  trail('traseu-c', 'Traseu C', 7100),
  trail('traseu-d', 'Traseu D', 3000),
];

const DETAIL = (summary: ReturnType<typeof trail>) => ({
  ...summary,
  description: null,
  website: null,
  operator: null,
  network: null,
  min_ele_m: 800,
  max_ele_m: 1900,
  duration_reverse_s: 14_000,
  direction_confidence: 'high',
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
    osm_timestamp: null,
    imported_at: null,
  },
  attribution: ['© OpenStreetMap contributors (ODbL)'],
  tags: {},
});

async function mockApi(page: Page) {
  await page.route('**/api/v1/trails?**', (route) =>
    route.fulfill({
      json: { items: SUMMARIES, next_cursor: null, total_estimate: SUMMARIES.length },
    }),
  );
  await page.route('**/api/v1/trails/*/profile**', (route) =>
    route.fulfill({
      json: {
        direction: 'forward',
        sample_interval_m: 500,
        distances_m: [0, 500, 1000],
        elevations_m: [800, 1100, 900],
        parts: [{ start_index: 0, end_index: 2 }],
        ascent_m: 300,
        descent_m: 200,
        steepest: [],
      },
    }),
  );
  await page.route(/\/api\/v1\/trails\/[^/?]+$/, (route) => {
    const slug = new URL(route.request().url()).pathname.split('/').pop();
    const found = SUMMARIES.find((item) => item.slug === slug);
    return found
      ? route.fulfill({ json: DETAIL(found) })
      : route.fulfill({
          status: 404,
          json: { error: { code: 'not_found', message: 'x', details: {} } },
        });
  });
}

test('alege trasee din explorare și le compară', async ({ page }) => {
  await mockApi(page);
  await page.goto('/ro');
  const toggle = (name: string) => page.getByRole('button', { name: `Compară traseul ${name}` });
  await toggle('Traseu A').click();
  await expect(page.getByRole('link', { name: /Compară cele/ })).toHaveCount(0);
  await toggle('Traseu B').click();
  await toggle('Traseu C').click();
  await toggle('Traseu D').click();
  await expect(
    page.getByRole('region', { name: 'Trasee de comparat' }).getByRole('status'),
  ).toContainText('cel mult 3 trasee');
  await page.getByRole('link', { name: 'Compară cele 3 trasee alese' }).click();

  await expect(page).toHaveURL(/\/ro\/compare\?slugs=traseu-a,traseu-b,traseu-c/);
  await expect(page.getByRole('columnheader', { name: 'Traseu C' })).toBeVisible();
  const row = page.getByRole('row', { name: /^Lungime/ });
  await expect(row.getByRole('cell')).toHaveText(['9,8 km', '5,2 km', '7,1 km']);
  await expect(page.getByRole('list', { name: 'Legenda liniilor' })).toContainText(
    'linie punctată',
  );
});

test('parametri invalizi afișează mesajul', async ({ page }) => {
  await page.goto('/ro/compare?slugs=traseu-a');
  await expect(page.getByRole('alert')).toContainText('cel puțin 2 și cel mult 3');
  await expect(page.getByRole('link', { name: 'Înapoi la explorare' })).toBeVisible();
});

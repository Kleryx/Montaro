import { expect, type Page, test } from '@playwright/test';

const TILES = 'https://tiles.montaro.test';
const AREA_ID = '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f';

const CONFIG = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: TILES,
  sources: {
    basemap: `${TILES}/basemap.json`,
    trails: `${TILES}/trails.json`,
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
  attribution: ['© OpenStreetMap contributors', '© OpenMapTiles'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

function trail(slug: string, name: string, effort: number | null) {
  return {
    id: `id-${slug}`,
    slug,
    name,
    from_name: null,
    to_name: null,
    ref: null,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: 9800,
    ascent_m: 640,
    descent_m: 640,
    duration_s: 16_200,
    effort,
    sac_scale_max: null,
    is_loop: false,
    start: { type: 'Point', coordinates: [25.45, 45.4] },
    bbox: [25.4, 45.35, 25.5, 45.45],
    areas: [{ id: AREA_ID, kind: 'massif', name: 'Munții Bucegi' }],
    status: 'active',
  };
}

const ALL = [
  trail('busteni-omu', 'Bușteni – Vârful Omu', 2),
  trail('sinaia-cota-1400', 'Sinaia – Cota 1400', 1),
];
const MEDIUM = [ALL[0]];

/** Simulated API: the map, the trail list (the filters it was asked for are recorded) and search. */
async function mockApi(page: Page, requests: URLSearchParams[]) {
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (url.pathname.endsWith('/map/config')) return json(CONFIG);
    if (url.pathname.endsWith('/search')) {
      return json({
        items: [
          {
            type: 'area',
            id: AREA_ID,
            name: 'Munții Bucegi',
            category: 'massif',
            center: [25.4, 45.4],
            score: 0.9,
          },
        ],
      });
    }
    if (url.pathname.endsWith('/trails')) {
      requests.push(url.searchParams);
      const items = url.searchParams.getAll('effort').includes('2') ? MEDIUM : ALL;
      return json({ items, next_cursor: null, total_estimate: items.length });
    }
    return json(
      { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
      401,
    );
  });
  await page.route(`${TILES}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.json')) {
      const name = url.pathname.split('/').pop()?.replace('.json', '') ?? 'source';
      return route.fulfill({
        json: {
          tilejson: '3.0.0',
          tiles: [`${TILES}/${name}/{z}/{x}/{y}.pbf`],
          minzoom: 0,
          maxzoom: 14,
        },
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' });
  });
}

/** Search → area → filter by effort → open a trail. The list is a side panel or a bottom sheet. */
async function searchFilterOpen(page: Page, requests: URLSearchParams[]) {
  await mockApi(page, requests);
  await page.goto('/');
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await expect(page.getByRole('dialog', { name: 'Trasee din această zonă' })).toBeVisible();
  }

  const list = page.getByRole('list', { name: 'Lista de trasee' });
  await expect(list.getByRole('link', { name: 'Bușteni – Vârful Omu' })).toBeVisible();
  await expect(list.getByRole('link', { name: 'Sinaia – Cota 1400' })).toBeVisible();

  const box = page.getByRole('combobox', { name: 'Caută trasee, locuri și zone' });
  await box.pressSequentially('bucegi');
  await page.getByRole('option', { name: /Munții Bucegi/ }).click();
  await expect(page).toHaveURL(new RegExp(`area_id=${AREA_ID}`));
  await expect.poll(() => requests.some((query) => query.get('area_id') === AREA_ID)).toBe(true);

  await page.getByRole('button', { name: /^Filtre/ }).click();
  // The quick chips over the map also have "Mediu": take the one in the filters panel.
  await page
    .getByRole('dialog', { name: 'Filtre' })
    .getByRole('button', { name: 'mediu', exact: true })
    .click();
  await expect(page).toHaveURL(/effort=2/);
  await page.getByRole('button', { name: 'Arată traseele' }).click();

  await expect(list.getByRole('link', { name: 'Sinaia – Cota 1400' })).toHaveCount(0);
  expect(requests.at(-1)?.getAll('effort')).toEqual(['2']);
  expect(requests.at(-1)?.get('area_id')).toBe(AREA_ID);

  await list.getByRole('link', { name: 'Bușteni – Vârful Omu' }).click();
  await expect(page).toHaveURL(/\/trails\/busteni-omu$/);
}

test('căutare → filtru → deschiderea traseului, pe desktop', async ({ page }) => {
  const requests: URLSearchParams[] = [];
  await searchFilterOpen(page, requests);
});

test.describe('pe un viewport de 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('căutare → filtru → deschiderea traseului, cu lista într-un sheet', async ({ page }) => {
    const requests: URLSearchParams[] = [];
    await searchFilterOpen(page, requests);
  });
});

test('„Caută în această zonă” apare după ce harta e mutată', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests: URLSearchParams[] = [];
  await mockApi(page, requests);
  await page.goto('/#map=9/45.40000/25.40000');

  const map = page.getByRole('region', { name: 'Hartă' });
  await expect(page.getByRole('button', { name: 'Mărește' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Caută în această zonă' })).toHaveCount(0);
  // Keys move the map too: the button is for every kind of move, not only for dragging.
  await map.focus();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Caută în această zonă' }).click();
  await expect(page).toHaveURL(/bbox=/);
  await expect.poll(() => requests.some((query) => query.has('bbox'))).toBe(true);
});

test('filtrele rapide de efort de deasupra hărții schimbă căutarea', async ({ page }) => {
  const requests: URLSearchParams[] = [];
  await mockApi(page, requests);
  await page.goto('/');
  const quick = page.getByRole('group', { name: 'Filtre rapide după efort' });
  const medium = quick.getByRole('button', { name: 'Mediu' });
  await medium.click();
  await expect(medium).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/effort=2/);
  await expect.poll(() => requests.at(-1)?.getAll('effort')).toEqual(['2']);
  await medium.click();
  await expect(page).not.toHaveURL(/effort=/);
});

test.describe('ecranul hărții pe 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('acțiunile din antet stau într-un meniu de sticlă care se închide cu Escape', async ({
    page,
  }) => {
    await mockApi(page, []);
    await page.goto('/');
    const menu = page.getByRole('button', { name: /^Meniu/ });
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'Intră în cont' })).toBeVisible();
    await page.getByRole('link', { name: 'Intră în cont' }).focus();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeFocused();
  });

  test('fără scroll orizontal și cu ținte de cel puțin 44 px', async ({ page }) => {
    await mockApi(page, []);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Mărește' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    // The links in the trail cards cover the whole card (::after), so they are left out here.
    const targets = page.locator('button:visible, a:visible, input:visible');
    for (const target of await targets.all()) {
      if (await target.evaluate((el) => el.closest('[data-trail-id]') !== null)) continue;
      const box = await target.boundingBox();
      if (!box || box.x >= 390 || box.y >= 844) continue; // scrolled out of view
      expect(
        box.width,
        await target.evaluate((el) => el.outerHTML.slice(0, 80)),
      ).toBeGreaterThanOrEqual(44);
      expect(
        box.height,
        await target.evaluate((el) => el.outerHTML.slice(0, 80)),
      ).toBeGreaterThanOrEqual(44);
    }
  });
});

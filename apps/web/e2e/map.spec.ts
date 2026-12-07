import { expect, type Page, test } from '@playwright/test';

const TILES = 'https://tiles.montaro.test';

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

async function mockMap(page: Page) {
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/api/v1/map/config')
      ? route.fulfill({ json: CONFIG })
      : route.fulfill({
          status: 401,
          json: {
            error: { code: 'unauthorized', message: 'Authentication required.', details: {} },
          },
        }),
  );
  // TileJSON for every source, then empty vector tiles: no request leaves the test.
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

test('harta se încarcă și tastatura schimbă zoom-ul în URL', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockMap(page);
  await page.goto('/map#map=8/45.50000/25.00000');

  const map = page.getByRole('region', { name: 'Hartă' });
  await expect(map).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mărește' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Micșorează' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arată locația mea' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Orientează harta spre nord' })).toBeVisible();
  await expect(map.getByText('© OpenStreetMap contributors')).toBeAttached();
  await expect(map.getByTestId('map-scale')).toBeVisible();

  for (const name of ['Mărește', 'Arată locația mea']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  await map.focus();
  await page.keyboard.press('+');
  await expect(page).toHaveURL(/#map=9\/45\.50000\/25\.00000$/);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await expect(page).toHaveURL(/#map=7\/45\.50000\/25\.00000$/);
});

test('configurația indisponibilă arată eroarea și reîncercarea', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/**', (route) => {
    if (!route.request().url().includes('/api/v1/map/config')) {
      return route.fulfill({
        status: 401,
        json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
      });
    }
    calls += 1;
    return route.fulfill({
      status: 404,
      json: { error: { code: 'not_found', message: 'Missing.', details: {} } },
    });
  });
  await page.goto('/map');
  await expect(page.getByText('Harta nu s-a putut încărca')).toBeVisible();
  await page.getByRole('button', { name: 'Reîncearcă' }).click();
  await expect.poll(() => calls).toBeGreaterThanOrEqual(2);
});

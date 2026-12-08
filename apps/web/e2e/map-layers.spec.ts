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

test('straturile și legenda: alegerile rămân după reîncărcare, Escape închide panoul', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockMap(page);
  await page.goto('/map');

  const button = page.getByRole('button', { name: 'Straturi' });
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);

  await button.click();
  const panel = page.getByRole('dialog', { name: 'Straturi hărți' });
  const trails = panel.getByRole('switch', { name: 'Trasee' });
  await expect(trails).toBeChecked();
  // The mocked style has no points of interest, relief or alerts: those switches are not listed.
  await expect(panel.getByRole('switch', { name: 'Puncte de interes' })).toHaveCount(0);
  await trails.click();
  await expect(trails).not.toBeChecked();
  expect(await page.evaluate(() => window.localStorage.getItem('montaro.map.layers'))).toBe(
    '{"trails":false}',
  );

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await page.reload();
  await page.getByRole('button', { name: 'Straturi' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Straturi hărți' }).getByRole('switch', { name: 'Trasee' }),
  ).not.toBeChecked();
});

test('legenda arată marcajele, categoriile de puncte de interes și liniile paralele', async ({
  page,
}) => {
  await mockMap(page);
  await page.goto('/map');
  await page.getByRole('button', { name: 'Straturi' }).click();
  const panel = page.getByRole('dialog', { name: 'Straturi hărți' });
  await panel.getByRole('tab', { name: 'Legendă' }).click();

  await expect(panel.getByText('bandă roșie')).toBeVisible();
  await expect(panel.getByText('marcaj necunoscut')).toBeVisible();
  await expect(panel.getByText('Vârf', { exact: true })).toBeVisible();
  await expect(
    panel.getByText('Liniile paralele arată trasee care împart aceeași potecă'),
  ).toBeVisible();
});

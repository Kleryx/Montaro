import { readFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const SLUG = 'poiana-cabana-exemplu';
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

/** 1° of longitude at 45° is about 78.7 km. */
function trail(km: number) {
  const end = 25.45 + (km * 1000) / 78_715;
  return {
    id: '11111111-1111-4111-8111-111111111111',
    slug: SLUG,
    name: 'Poiana Izvoarelor – Cabana Exemplu',
    from_name: 'Poiana Izvoarelor',
    to_name: 'Cabana Exemplu',
    ref: null,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: 'red:white:red_bar' },
    length_m: km * 1000,
    ascent_m: 1100,
    descent_m: null,
    duration_s: 14400,
    effort: 3,
    sac_scale_max: 'T2',
    is_loop: false,
    start: { type: 'Point', coordinates: [25.45, 45] },
    bbox: [25.45, 45, end, 45.01],
    areas: [],
    status: 'active',
    description: null,
    website: null,
    operator: null,
    network: null,
    min_ele_m: 820,
    max_ele_m: 1960,
    duration_reverse_s: null,
    direction_confidence: 'high',
    osm_direction_reversed: false,
    gaps: { count: 0, length_m: 0 },
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [
          [25.45, 45],
          [(25.45 + end) / 2, 45.01],
          [end, 45],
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
    tags: {},
  };
}

/** The API and the tiles are simulated: the map draws empty tiles and the trail line. */
async function mockApi(page: Page, km: number) {
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/api/v1/map/config')
      ? route.fulfill({ json: CONFIG })
      : route.fulfill({ json: trail(km) }),
  );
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

test.describe('harta de tipărit', () => {
  test('descarcă un PDF A4 cu două pagini și progres pe pagini', async ({ page }) => {
    test.setTimeout(120_000);
    await mockApi(page, 8);
    await page.goto(`/trails/${SLUG}/print`);
    await expect(page.getByRole('heading', { level: 1, name: 'Harta de tipărit' })).toBeVisible();
    await expect(page.getByText('Harta are 2 pagini.')).toBeVisible();

    const button = page.getByRole('button', { name: 'Descarcă PDF' });
    await expect(button).toBeEnabled();
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);

    const download = page.waitForEvent('download', { timeout: 100_000 });
    await button.click();
    await expect(page.getByText(/Se generează pagina [12] din 2/)).toBeVisible();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`montaro-${SLUG}-1-25000-portrait.pdf`);
    await expect(page.getByText('PDF-ul e gata și a fost trimis spre descărcare.')).toBeVisible();

    const pdf = (await readFile((await file.path()) ?? '')).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    // The map image is drawn at 300 DPI: 190 mm wide is about 2244 pixels.
    const width = /\/Subtype \/Image\s*\/Width (\d+)/.exec(pdf);
    expect(Number(width?.[1])).toBeGreaterThanOrEqual(2200);
    // The off-screen map is removed afterwards.
    await expect(page.getByTestId('map-print-renderer')).toHaveCount(0);
  });

  test('peste 6 pagini: mesajul cere scara 1:50.000', async ({ page }) => {
    await mockApi(page, 30);
    await page.goto(`/trails/${SLUG}/print`);
    await expect(
      page.getByText('Traseul e prea lung pentru tipărire la această scară. Alege 1:50.000.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descarcă PDF' })).toBeDisabled();
    await page.getByRole('radio', { name: '1:50.000' }).click();
    await expect(page.getByText('Harta are 4 pagini.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descarcă PDF' })).toBeEnabled();
  });

  test('în engleză', async ({ page }) => {
    await mockApi(page, 2);
    await page.goto(`/en/trails/${SLUG}/print`);
    await expect(page.getByRole('heading', { level: 1, name: 'Printable map' })).toBeVisible();
    await expect(page.getByText('The map has one page.')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'A4 landscape' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
  });
});

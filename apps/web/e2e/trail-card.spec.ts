import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import jsQR from 'jsqr';

const SLUG = 'poiana-cabana-exemplu';

const full = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: SLUG,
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
    {
      id: 'p2',
      category: 'spring',
      name: 'Izvorul Exemplu',
      ele_m: 1300,
      distance_along_m: 2500,
      distance_from_trail_m: 12,
      geometry: { type: 'Point', coordinates: [25.46, 45.41] },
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
  attribution: ['© OpenStreetMap contributors (ODbL)'],
  tags: {},
};

const minimal = {
  ...full,
  from_name: null,
  to_name: null,
  marking: null,
  length_m: null,
  ascent_m: null,
  descent_m: null,
  duration_s: null,
  duration_reverse_s: null,
  start: null,
  pois: [],
  areas: [],
};

/** The API is simulated; the trail page is rendered by the browser when the server cannot reach it. */
async function mockApi(page: Page, trail: unknown) {
  await page.route('**/api/v1/**', (route) => route.fulfill({ json: trail }));
}

/** Decodes the QR code that is on the screen: rasterizes its SVG path and reads it with jsQR. */
async function decodeQr(page: Page): Promise<string | null> {
  const svg = page.locator('svg[data-qr-text]');
  const viewBox = (await svg.getAttribute('viewBox')) ?? '';
  const d = (await svg.locator('path').getAttribute('d')) ?? '';
  const full = Number(viewBox.split(' ')[2]);
  const scale = 8;
  const quiet = 2;
  const side = full * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
    for (let row = 0; row < scale; row += 1) {
      for (let col = 0; col < Number(w) * scale; col += 1) {
        const i =
          (((Number(y) + quiet) * scale + row) * side + (Number(x) + quiet) * scale + col) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
      }
    }
  }
  return jsQR(pixels, side, side)?.data ?? null;
}

async function checkAxe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('cartonașul traseului', () => {
  test('conținut complet, QR corect, coordonate în ambele formate și axe', async ({ page }) => {
    await mockApi(page, full);
    await page.goto(`/trails/${SLUG}/card`);
    const card = page.getByRole('article');
    await expect(card.getByRole('heading', { level: 1, name: full.name })).toBeVisible();
    await expect(card).toContainText('9,8 km');
    await expect(card).toContainText('1.100 m');
    await expect(card).toContainText('4 h 0 min');
    await expect(card).toContainText('Cabană: Cabana Exemplu · 4,2 km de la start');
    await expect(card).toContainText('Izvor: Izvorul Exemplu · 2,5 km de la start');
    await expect(card.getByRole('link', { name: '112' })).toBeVisible();
    await expect(card.getByRole('link', { name: '0725 826 668' })).toBeVisible();
    await expect(card).toContainText('Zecimal: 45.400000, 25.450000');
    await expect(card).toContainText('45°24′00″ N, 25°27′00″ E');
    await expect(card).toContainText(
      'Informațiile pot fi depășite. Verifică pagina traseului înainte de plecare.',
    );
    await expect(card).toContainText(/Generat la \d{1,2} \p{L}+ \d{4}/u);

    await expect(page.locator('svg[data-qr-text]')).toBeVisible();
    expect(await decodeQr(page)).toBe(`http://localhost:3000/trails/${SLUG}`);

    const print = page.getByRole('button', { name: 'Tipărește' });
    const box = await print.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await checkAxe(page);
  });

  test('în engleză: textele și adresa QR cu prefixul limbii', async ({ page }) => {
    await mockApi(page, full);
    await page.goto(`/en/trails/${SLUG}/card`);
    const card = page.getByRole('article');
    await expect(card).toContainText('Mountain hut: Cabana Exemplu · 4.2 km from the start');
    await expect(card).toContainText('Start coordinates');
    await expect(card).toContainText(
      'Information may be out of date. Check the trail page before you leave.',
    );
    expect(await decodeQr(page)).toBe(`http://localhost:3000/en/trails/${SLUG}`);
    await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
    await checkAxe(page);
  });

  test('valorile lipsă apar ca „necunoscut”', async ({ page }) => {
    await mockApi(page, minimal);
    await page.goto(`/trails/${SLUG}/card`);
    const card = page.getByRole('article');
    await expect(card.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(card.getByText('necunoscut', { exact: true })).toHaveCount(6);
    await expect(card).not.toContainText(/\b0 m\b/);
  });

  test('tipărirea produce o singură pagină A6 peisaj (export PDF)', async ({ page }) => {
    await mockApi(page, full);
    await page.goto(`/trails/${SLUG}/card`);
    await expect(page.getByRole('article')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    // Only the card is visible; the print button is not.
    await expect(page.getByRole('button', { name: 'Tipărește' })).toBeHidden();
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    const media = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf);
    // A6 landscape is 148 × 105 mm = 419.5 × 297.6 pt.
    expect(Math.abs(Number(media?.[1]) - 419.5)).toBeLessThanOrEqual(1);
    expect(Math.abs(Number(media?.[2]) - 297.6)).toBeLessThanOrEqual(1);
  });
});

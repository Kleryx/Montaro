import { expect, type Page, test } from '@playwright/test';

const AREA_ID = '11111111-1111-4111-8111-111111111111';

function trail(id: string, name: string) {
  return {
    id,
    slug: id,
    name,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red' },
    length_m: 8000,
    ascent_m: 600,
    duration_s: 10800,
    effort: 2,
    start: null,
    areas: [{ id: AREA_ID, kind: 'massif', name: 'Bucegi' }],
  };
}

const ANSWER = {
  filters: {
    activity: 'hiking',
    length_max: 10000,
    area_name: 'Bucegi',
    area_id: AREA_ID,
    has_water: true,
  },
  chips: [
    { field: 'length_max', value: 10000 },
    { field: 'area_name', value: 'Bucegi' },
    { field: 'has_water', value: true },
  ],
  unsupported: ['parcare gratuită'],
  results: { items: [trail('busteni-omu', 'Bușteni – Vârful Omu')], next_cursor: null },
  provider: 'anthropic',
  model: 'test-model',
};

async function mockApi(page: Page, aiStatus: number, trailRequests: string[] = []) {
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/v1/ai-search')) {
      return aiStatus === 200
        ? route.fulfill({ json: ANSWER })
        : route.fulfill({
            status: aiStatus,
            json: { error: { code: 'provider_not_configured', message: 'No key.', details: {} } },
          });
    }
    if (url.pathname.endsWith('/api/v1/trails')) {
      trailRequests.push(url.search);
      return route.fulfill({
        json: {
          items: [trail('poiana-stanii', 'Poiana Stânii – Cabana Omu')],
          next_cursor: null,
          total_estimate: 1,
        },
      });
    }
    if (url.pathname.endsWith('/api/v1/search')) return route.fulfill({ json: { items: [] } });
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    });
  });
}

test('descrie tura, vezi filtrele înțelese, elimină unul și lista se reface', async ({ page }) => {
  const trailRequests: string[] = [];
  await mockApi(page, 200, trailRequests);
  await page.goto('/search/ai');

  await expect(page.getByText('Rezultatele vin doar din traseele din Montaro.')).toBeVisible();
  await page.getByLabel('Descrie tura pe care o cauți').fill('traseu scurt în Bucegi cu apă');
  await page.getByRole('button', { name: 'Caută' }).click();

  const chips = page.getByRole('list', { name: 'Ce am înțeles' });
  await expect(chips.getByText('Lungime maximă: 10 km')).toBeVisible();
  await expect(chips.getByText('Zonă: Bucegi')).toBeVisible();
  await expect(page.getByText('Nu pot filtra după: parcare gratuită')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bușteni – Vârful Omu' })).toBeVisible();

  await page.getByRole('button', { name: 'Elimină filtrul: Cu apă pe traseu' }).click();
  await expect(page.getByRole('link', { name: 'Poiana Stânii – Cabana Omu' })).toBeVisible();
  await expect(chips.getByText('Cu apă pe traseu')).toHaveCount(0);
  expect(trailRequests).toHaveLength(1);
  expect(trailRequests[0]).toContain('length_max=10000');
  expect(trailRequests[0]).not.toContain('has_water');
});

test('fără furnizor AI, căutarea obișnuită preia întrebarea, cu mesaj', async ({ page }) => {
  await mockApi(page, 503);
  await page.goto('/search/ai');
  await page.getByLabel('Descrie tura pe care o cauți').fill('traseu ușor în Retezat');
  await page.getByRole('button', { name: 'Caută' }).click();

  await expect(page).toHaveURL(/\/search\?q=traseu(%20|\+)u%C8%99or/);
  await expect(
    page.getByText('Căutarea AI nu e disponibilă acum; am folosit căutarea obișnuită.'),
  ).toBeVisible();
});

test('pagina de căutare are linkul „Caută descriind tura”', async ({ page }) => {
  await mockApi(page, 200);
  await page.goto('/search');
  await page.getByRole('link', { name: 'Caută descriind tura' }).click();
  await expect(page).toHaveURL(/\/search\/ai$/);
});

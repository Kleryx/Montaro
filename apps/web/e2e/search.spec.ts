import { expect, type Page, test } from '@playwright/test';

const ITEMS = [
  {
    type: 'trail',
    id: 't-1',
    slug: 'busteni-omu',
    name: 'Bușteni – Vârful Omu',
    marking: { shape: 'stripe', color: 'red' },
    length_m: 9800,
    center: [25.45, 45.4],
    score: 0.9,
  },
  {
    type: 'poi',
    id: 'p-1',
    name: 'Vârful Omu',
    category: 'peak',
    subtitle: 'Prahova',
    center: [25.456, 45.445],
    score: 0.8,
  },
];

async function mockApi(page: Page, requests: string[]) {
  await page.route('**/api/v1/search**', (route) => {
    requests.push(new URL(route.request().url()).searchParams.get('q') ?? '');
    return route.fulfill({ json: { items: ITEMS } });
  });
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/api/v1/search')
      ? route.fallback()
      : route.fulfill({
          status: 401,
          json: {
            error: { code: 'unauthorized', message: 'Authentication required.', details: {} },
          },
        }),
  );
}

test('sugestii cu tastatura: tastarea trimite o singură cerere, Enter deschide traseul', async ({
  page,
}) => {
  const requests: string[] = [];
  await mockApi(page, requests);
  await page.goto('/search');

  const box = page.getByRole('combobox', { name: 'Caută trasee, locuri și zone' });
  await box.pressSequentially('varf');
  const list = page.getByRole('listbox', { name: 'Rezultate de căutare' });
  await expect(list.getByText('bandă roșie')).toBeVisible();
  await expect(list.getByText('9,8 km')).toBeVisible();
  expect(requests.filter((q) => q === 'varf')).toHaveLength(1);

  await box.press('ArrowDown');
  await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/trails\/busteni-omu$/);
});

test('pagina de căutare arată toate rezultatele, pe file', async ({ page }) => {
  const requests: string[] = [];
  await mockApi(page, requests);
  await page.goto('/search?q=omu');

  await expect(page.getByRole('tab', { name: 'Toate (2)' })).toBeVisible();
  await page.getByRole('tab', { name: 'Locuri (1)' }).click();
  await expect(page.getByRole('link', { name: /Vârful Omu/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Bușteni/ })).toHaveCount(0);
});

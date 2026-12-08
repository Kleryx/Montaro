import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // No API in smoke tests: the session endpoint answers "anonymous".
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
});

test('pagina principală în română', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  const nav = page.getByRole('navigation', { name: 'Navigare principală' }).first();
  for (const label of ['Explorează', 'Planifică', 'Activități', 'Salvate', 'Siguranță']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Intră în cont' })).toBeVisible();
});

test('pagina principală în engleză', async ({ page }) => {
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).first();
  await expect(nav.getByRole('link', { name: 'Explore' })).toBeVisible();
  await nav.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/en\/plan$/);
});

test('pe telefon navigarea e jos, cu ținte de cel puțin 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const bottom = page.getByTestId('bottom-nav');
  await expect(bottom).toBeVisible();
  const box = await bottom.boundingBox();
  // On the map screen the bar floats over the map, 28 px above the bottom edge.
  expect(box && box.y + box.height).toBeCloseTo(844 - 28, 0);
  for (const link of await bottom.getByRole('link').all()) {
    const size = await link.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
  }
});

test('fără rețea apare bannerul offline', async ({ page, context }) => {
  await page.goto('/');
  // The home page has other live regions (search, list): only the banner is checked.
  const banner = page.getByRole('status').filter({ hasText: 'Nu ai conexiune la internet' });
  await context.setOffline(true);
  await expect(banner).toHaveText(
    'Nu ai conexiune la internet. Unele informații pot fi neactualizate.',
  );
  await context.setOffline(false);
  await expect(banner).toHaveCount(0);
});

test('pagina placeholder și pagina inexistentă', async ({ page }) => {
  for (const path of ['/activities']) {
    await page.goto(path);
    await expect(page.getByText('În curând')).toBeVisible();
  }
  const response = await page.goto('/nu-exista');
  expect(response?.status()).toBe(404);
  await expect(page.getByText('Pagina nu există.')).toBeVisible();
});

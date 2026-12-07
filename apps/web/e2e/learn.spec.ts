import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
});

test('de la /learn la ghidul marcajelor (română)', async ({ page }) => {
  await page.goto('/learn');
  await expect(page.getByRole('heading', { level: 1, name: 'Ghiduri' })).toBeVisible();
  await page.getByRole('link', { name: /Cum citești marcajele turistice/ }).click();
  await expect(page).toHaveURL(/\/learn\/marcaje$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Cum citești marcajele turistice',
  );
  await expect(page.getByText('Ghid în curs de verificare de echipa Montaro')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Surse' })).toBeVisible();
});

test('de la /en/learn la ghidul marcajelor (engleză)', async ({ page }) => {
  await page.goto('/en/learn');
  await page.getByRole('link', { name: /How to read trail markings/ }).click();
  await expect(page).toHaveURL(/\/en\/learn\/marcaje$/);
  await expect(page.getByText('Guide being reviewed by the Montaro team')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible();
});

test('un ghid inexistent dă 404', async ({ page }) => {
  const response = await page.goto('/learn/nu-exista');
  expect(response?.status()).toBe(404);
});

import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
});

test('schimbarea limbii păstrează pagina și query-ul', async ({ page, context }) => {
  await page.goto('/activities?tab=vreme&zi=2');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');

  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/activities\?tab=vreme&zi=2$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Activities' })).toBeVisible();
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === 'NEXT_LOCALE')?.value).toBe('en');

  await page.getByRole('link', { name: 'Română' }).click();
  await expect(page).toHaveURL(/\/activities\?tab=vreme&zi=2$/);
  await expect(page).not.toHaveURL(/\/en\//);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  expect((await context.cookies()).find((c) => c.name === 'NEXT_LOCALE')?.value).toBe('ro');
});

test('comutatorul e accesibil de pe telefon', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/plan');
  const link = page.getByRole('link', { name: 'English' });
  await expect(link).toBeVisible();
  const box = await link.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await link.click();
  await expect(page).toHaveURL(/\/en\/plan$/);
});

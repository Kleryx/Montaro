import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
});

async function backgroundOf(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

test('tema aleasă se păstrează după reîncărcare, aplicată de server', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');

  await page.getByRole('button', { name: 'Temă' }).click();
  await page.getByRole('menuitemradio', { name: 'Întunecată' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await backgroundOf(page)).toBe('rgb(14, 20, 23)');

  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === 'montaro_theme')?.value).toBe('dark');

  // No flash: the HTML sent by the server already carries the theme.
  const html = await (await page.request.get('/')).text();
  expect(html).toMatch(/<html[^>]*data-theme="dark"/);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await backgroundOf(page)).toBe('rgb(14, 20, 23)');
});

test('tema Soare folosește fundal alb și text negru', async ({ page, context }) => {
  await context.addCookies([{ name: 'montaro_theme', value: 'sun', url: 'http://localhost:3000' }]);
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sun');
  expect(await backgroundOf(page)).toBe('rgb(255, 255, 255)');
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(0, 0, 0)');
  await page.getByRole('button', { name: 'Theme' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Sun' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('o valoare necunoscută în cookie revine la tema sistemului', async ({ page, context }) => {
  await context.addCookies([
    { name: 'montaro_theme', value: 'neon', url: 'http://localhost:3000' },
  ]);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
});
